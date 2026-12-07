import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server.js';
import { expirationFrom, openStore } from '../src/store.js';
import { createMailBudget } from '../src/services.js';

test('fixed duration handles month-end and leap years in UTC', () => {
  assert.equal(expirationFrom(1,new Date('2028-01-31T10:00:00Z')),'2028-02-29T10:00:00.000Z');
  assert.equal(expirationFrom(12,new Date('2028-02-29T10:00:00Z')),'2029-02-28T10:00:00.000Z');
});

test('protected dashboard, guest support, invoice checkout, coupons, trials, activation and offline refund', async (context) => {
  context.mock.timers.enable({apis:['Date'],now:Date.now()});
  const origin='http://127.0.0.1:3000', ownerEmail='owner@example.test', password='testing-only-password';
  const delivery=[];
  const server=await createApp({env:{APP_URL:origin,OWNER_EMAIL:ownerEmail,OWNER_PASSWORD:password},path:':memory:',workers:false,
    mailClient:{sendMail:async mail=>delivery.push(mail),verify:async()=>{}}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  context.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  function browser() {
    const jar=new Map();
    return async (path,body,requestOrigin=origin) => {
      const headers={cookie:[...jar.entries()].map(([k,v])=>k+'='+v).join('; ')};
      if(body!==undefined) Object.assign(headers,{origin:requestOrigin,'content-type':'application/json'});
      const res=await fetch(base+path,{headers,method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)});
      for(const cookie of res.headers.getSetCookie()) {
        const [name,value]=cookie.split(';')[0].split('=');
        jar.set(name,value);
      }
      return { status:res.status, body:await res.json() };
    };
  }
  const owner=browser(), customer=browser(), guest=browser(), unrelated=browser();
  assert.equal((await customer('/api/admin')).status,403);
  assert.equal((await customer('/api/checkout',{planId:'annual'})).status,401);
  assert.equal((await owner('/api/login',{email:ownerEmail,password},'https://elsewhere.test')).status,403);
  assert.equal((await owner('/api/login',{email:ownerEmail,password})).status,200);
  assert.equal((await customer('/api/register',{name:'Taylor',email:'taylor@example.test',password})).status,400);
  const sent=await customer('/api/auth/signup/send',{email:'taylor@example.test'});
  assert.equal(sent.status,202);
  const code=delivery.at(-1).text.match(/Code: (\d{6})/)[1];
  assert.equal((await customer('/api/auth/signup/verify',{challenge:sent.body.challenge,code,name:'Taylor',password})).status,200);
  assert.equal((await customer('/api/bootstrap')).body.user.role,'customer');
  assert.equal((await customer('/api/admin/plan',{})).status,403);
  assert.equal((await customer('/api/admin/integrations')).status,403);
  const connection=(await owner('/api/admin/integrations')).body.checks;
  assert.equal(connection.find(check=>check.label==='SQLite database').state,'connected');
  assert.equal(connection.find(check=>check.label==='Transactional email').state,'connected');
  const firstSend=(await guest('/api/chat',{message:'Does this work on TV?'})).body;
  assert.equal(firstSend.messages.length,1);
  assert.equal(firstSend.nextReplyIn,2000);
  context.mock.timers.tick(2000);
  const firstChat=(await guest('/api/chat')).body.messages;
  assert.equal(firstChat.length,2);
  assert.equal(firstChat[1].name,'StreamHarbor Assistant');
  assert.equal((await guest('/api/chat/unread')).body.unread,0);
  await guest('/api/chat',{message:'I have a Fire TV.'});
  context.mock.timers.tick(2000);
  const fire=(await guest('/api/chat')).body.messages;
  assert.equal(fire.length,4);
  assert.equal(fire.at(-1).href,'/help#fire');
  assert.equal((await unrelated('/api/chat')).body.messages.length,0);
  const thread=(await owner('/api/admin')).body.threads[0].id;
  assert.equal((await owner('/api/admin/chat?thread='+thread,{typing:true})).status,200);
  assert.equal((await guest('/api/chat')).body.staffTyping,true);
  assert.equal((await owner('/api/admin/chat?thread='+thread,{message:'What model do you use?'})).status,200);
  const reply=(await guest('/api/chat')).body.messages.at(-1);
  assert.equal(reply.name,'StreamHarbor Support');
  assert.equal((await guest('/api/chat')).body.staffTyping,false);
  assert.equal((await guest('/api/chat/unread')).body.unread,1);
  assert.equal((await guest('/api/chat/read',{seen:reply.id})).body.unread,0);
  assert.equal((await customer('/api/admin/coupon',{code:'WELCOME10',percent:10,enabled:true})).status,403);
  assert.equal((await owner('/api/admin/coupon',{code:'WELCOME10',percent:10,enabled:true})).status,200);
  assert.deepEqual((await guest('/api/checkout/quote',{planId:'monthly',coupon:'welcome10'})).body,{code:'WELCOME10',subtotal:1299,discount:129,total:1170});
  const selection={planId:'monthly',country:'IE',coupon:'WELCOME10',expectedTotal:1170};
  assert.equal((await customer('/api/checkout',selection)).status,410);
  assert.equal((await guest('/api/invoices/request',selection)).status,401);
  assert.equal((await customer('/api/invoices/request',{...selection,expectedTotal:1})).status,409);
  const invoice=(await customer('/api/invoices/request',selection)).body;
  assert.match(invoice.id,/^INV-[0-9A-F]{12}$/);
  assert.equal(invoice.total,1170);
  assert.equal((await customer('/api/invoices/request',selection)).body.id,invoice.id);
  assert.equal((await owner('/api/admin/invoice',{id:invoice.id,status:'contacted',note:'Follow-up scheduled'})).status,200);
  assert.equal((await customer('/api/admin/invoice/paid',{id:invoice.id,received:true})).status,403);
  assert.equal((await owner('/api/admin/invoice/paid',{id:invoice.id,received:false})).status,400);
  const receipt=await owner('/api/admin/invoice/paid',{id:invoice.id,received:true});
  assert.equal(receipt.status,200);
  assert.equal((await owner('/api/admin/invoice/paid',{id:invoice.id,received:true})).body.orderId,receipt.body.orderId);
  let [order]=(await customer('/api/account')).body.orders;
  assert.equal(order.amount,1170);
  assert.equal(order.coupon,'WELCOME10');
  assert.equal(order.country,'IE');
  assert.equal(order.status,'paid');
  assert.equal((await customer('/api/order/confirmation?order='+order.id)).body.order.amount,1170);
  assert.equal((await owner('/api/order/confirmation?order='+order.id)).status,404);
  assert.equal((await customer('/api/admin/activate',{id:order.id})).status,403);
  assert.equal((await owner('/api/admin/activate',{id:order.id,access:'javascript:alert(1)'})).status,400);
  assert.equal((await owner('/api/admin/activate',{id:order.id,access:'https://screen.example.test/setup',note:'Use the setup link.'})).status,200);
  [order]=(await customer('/api/account')).body.orders;
  assert.equal(order.status,'active');
  assert.equal(order.access_url,'https://screen.example.test/setup');
  assert.equal((await owner('/api/admin')).body.mail.length,4);
  assert.equal((await owner('/api/admin/refund',{id:order.id})).status,400);
  assert.equal((await owner('/api/admin/refund',{id:order.id,refundedOffline:true})).status,200);
  [order]=(await customer('/api/account')).body.orders;
  assert.equal(order.status,'refunded');
  assert.equal(order.access_url,null);
  const dashboard=(await owner('/api/admin')).body;
  assert.ok(dashboard.audit.some(entry=>entry.action==='invoice.payment-recorded'));
  assert.equal(dashboard.mail.length,5);
  assert.equal((await customer('/api/bootstrap')).body.trialHours,72);
  assert.equal((await customer('/api/trial',{device:'Android',country:'IE',planId:'monthly'})).status,201);
  assert.equal((await customer('/api/trial',{device:'Android',country:'IE'})).status,409);
  const requested=(await owner('/api/admin')).body.trials[0];
  assert.equal(requested.status,'pending');
  assert.equal(requested.plan_name,'Monthly');
  assert.equal((await owner('/api/admin/trial',{id:requested.user_id,action:'active',note:'Follow the Android device guide.'})).status,200);
  const active=(await customer('/api/trial')).body.trial;
  assert.equal(active.status,'active');
  assert.ok(Math.abs(Date.parse(active.expires_at)-Date.now()-72*3_600_000)<5000);
  const settings={whatsappNumber:'+44 7352 922395',whatsappEnabled:true,invoiceEnabled:true,autoAnswers:true,supportEmail:'support@example.test'};
  assert.equal((await customer('/api/admin/settings',settings)).status,403);
  assert.equal((await owner('/api/admin/settings',settings)).status,200);
  assert.equal((await customer('/api/bootstrap')).body.whatsapp,'447352922395');
  assert.equal((await owner('/api/admin/plan',{id:null,name:'Two months',months:2,amount:1999,connections:2,enabled:true})).status,200);
  const newPlan=(await customer('/api/bootstrap')).body.plans.find(plan=>plan.months===2);
  assert.equal(newPlan.amount,1999);
  assert.equal((await owner('/api/admin/plan',{id:newPlan.id,name:'Two months',months:3,amount:1999,connections:2,enabled:true})).status,409);
  assert.equal((await owner('/api/admin/settings',{...settings,whatsappEnabled:false,autoAnswers:false,trialHours:96})).status,200);
  assert.equal((await customer('/api/bootstrap')).body.invoiceAssistance,true);
  assert.equal((await customer('/api/bootstrap')).body.trialHours,96);
  assert.equal((await customer('/api/invoices/request',selection)).body.whatsapp,'');
  assert.equal((await owner('/api/admin/settings',{...settings,invoiceEnabled:false})).status,200);
  assert.equal((await customer('/api/invoices/request',selection)).status,503);
});

test('password reset uses a purpose-bound OTP and revokes prior sessions',async t=>{
  const origin='http://127.0.0.1:3000', email='reset@example.test', old=randomUUID(), replacement=randomUUID();
  const delivery=[];
  const server=await createApp({env:{APP_URL:origin},path:':memory:',workers:false,mailClient:{sendMail:async mail=>delivery.push(mail)}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const signup=await post('/api/auth/signup/send',{email}).then(r=>r.json());
  const signupCode=delivery.at(-1).text.match(/Code: (\d{6})/)[1];
  assert.match(delivery.at(-1).html,/Verify your email/);
  const signed=await post('/api/auth/signup/verify',{challenge:signup.challenge,code:signupCode,name:'Customer',password:old});
  assert.equal(signed.status,200);
  const session=signed.headers.getSetCookie()[0].split(';')[0];
  const missing=await post('/api/auth/password-reset/send',{email:'absent@example.test'});
  assert.equal(missing.status,202);
  assert.equal(delivery.length,1);
  const reset=await post('/api/auth/password-reset/send',{email}).then(r=>r.json());
  const code=delivery.at(-1).text.match(/Code: (\d{6})/)[1];
  assert.match(delivery.at(-1).html,/Reset your password/);
  assert.equal((await post('/api/auth/email-code/verify',{challenge:reset.challenge,code})).status,400);
  const body={challenge:reset.challenge,code,password:replacement};
  assert.equal((await post('/api/auth/password-reset/verify',body)).status,200);
  assert.equal((await post('/api/auth/password-reset/verify',body)).status,400);
  assert.equal((await fetch(base+'/api/account',{headers:{cookie:session}})).status,401);
  assert.equal((await post('/api/login',{email,password:old})).status,401);
  assert.equal((await post('/api/login',{email,password:replacement})).status,200);
});

test('email budget reserves one shared slot per SMTP attempt and expires after 24 hours',async()=>{
  const db=await openStore(':memory:');
  try {
    const budget=createMailBudget(db,2), now=100000;
    assert.equal(await budget.reserve(now),true);
    assert.equal(await budget.reserve(now+1),true);
    assert.equal(await budget.reserve(now+2),false);
    assert.deepEqual(await budget.status(now+2),{limit:2,used:2});
    assert.equal(await budget.reserve(now+86400000),true);
    assert.deepEqual(await budget.status(now+86400000),{limit:2,used:2});
  } finally { await db.close(); }
});

test('Google OAuth uses PKCE, rejects foreign state, and returns to the chosen pass', async (context) => {
  const appUrl='http://127.0.0.1:3000';
  const outbound=[];
  const server=await createApp({path:':memory:',workers:false,
    env:{APP_URL:appUrl,GOOGLE_CLIENT_ID:'fixture-client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture-secret'},
    googleFetch:async (url,options)=>{
      outbound.push({url,options});
      if(url.endsWith('/token')) return Response.json({access_token:'fixture-access-token'});
      return Response.json({sub:'fixture-google-account',email:'google@example.test',email_verified:true,name:'Google customer'});
    }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  context.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const start=await fetch(base+'/api/oauth/google?flow=checkout&plan=annual&hl=de',{redirect:'manual'});
  assert.equal(start.status,303);
  const consent=new URL(start.headers.get('location'));
  assert.equal(consent.origin,'https://accounts.google.com');
  assert.equal(consent.searchParams.get('code_challenge_method'),'S256');
  assert.equal(consent.searchParams.get('hl'),'de');
  assert.equal(consent.searchParams.get('redirect_uri'),appUrl+'/api/oauth/google/callback');
  const state=consent.searchParams.get('state');
  const cookie=start.headers.getSetCookie()[0].split(';')[0];
  const invalid=await fetch(base+'/api/oauth/google/callback?state='+state+'&code=fixture',{redirect:'manual'});
  assert.equal(invalid.headers.get('location'),'/account?oauth=failed');
  assert.equal(outbound.length,0);
  const callback=await fetch(base+'/api/oauth/google/callback?state='+state+'&code=fixture',{redirect:'manual',headers:{cookie}});
  assert.equal(callback.headers.get('location'),'/checkout?plan=annual');
  assert.equal(outbound.length,2);
  assert.equal(outbound[0].options.body.get('code_verifier').length,43);
  const session=callback.headers.getSetCookie().find(value=>value.startsWith('yasir_session=')).split(';')[0];
  const customer=await fetch(base+'/api/bootstrap',{headers:{cookie:session}}).then(response=>response.json());
  assert.equal(customer.user.email,'google@example.test');
  const replay=await fetch(base+'/api/oauth/google/callback?state='+state+'&code=fixture',{redirect:'manual',headers:{cookie}});
  assert.equal(replay.headers.get('location'),'/account?oauth=failed');
  assert.equal(outbound.length,2);
});

test('email OTP signs in only with the matching one-time code', async (context) => {
  const origin='http://127.0.0.1:3000';
  const delivery=[];
  const server=await createApp({path:':memory:',workers:false,env:{ APP_URL:origin,MAIL_FROM:'support@example.test' },
    mailClient:{sendMail:async message=>delivery.push(message)}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  context.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const sent=await post('/api/auth/email-code/send',{email:'otp@example.test'});
  assert.equal(sent.status,202);
  const {challenge}=await sent.json();
  assert.equal(delivery.length,1);
  assert.equal(delivery[0].to,'otp@example.test');
  const code=delivery[0].text.match(/\b\d{6}\b/)[0];
  const wrong=code==='123456'?'654321':'123456';
  assert.equal((await post('/api/auth/email-code/verify',{challenge,code:wrong})).status,400);
  const verified=await post('/api/auth/email-code/verify',{challenge,code});
  assert.equal(verified.status,200);
  const cookie=verified.headers.getSetCookie()[0].split(';')[0];
  const signedIn=await fetch(base+'/api/bootstrap',{headers:{cookie}}).then(response=>response.json());
  assert.equal(signedIn.user.email,'otp@example.test');
  assert.equal((await post('/api/auth/email-code/verify',{challenge,code})).status,400);
});
