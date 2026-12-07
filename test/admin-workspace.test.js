import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';
import { createMailBudget, queueMail, startMailWorker } from '../src/services.js';

test('admin sections return only requested data and owner queues a verified customer notification',async t=>{
  const origin='http://127.0.0.1:3000', ownerEmail='operator@example.test', customerEmail='customer@example.test';
  const password=randomUUID(), delivered=[];
  const server=await createApp({env:{APP_URL:origin,OWNER_EMAIL:ownerEmail,OWNER_PASSWORD:password},path:':memory:',workers:false,
    mailClient:{verify:async()=>{},sendMail:async mail=>delivered.push(mail)}});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  function session() {
    let cookie='';
    return async (route,body)=>{
      const response=await fetch(base+route,{method:body===undefined?'GET':'POST',
        headers:{cookie,...(body===undefined?{}:{origin,'Content-Type':'application/json'})},
        body:body===undefined?undefined:JSON.stringify(body)});
      cookie=response.headers.getSetCookie().find(value=>value.startsWith('yasir_session='))?.split(';')[0] || cookie;
      return {status:response.status,body:await response.json()};
    };
  }
  const owner=session(), customer=session();
  assert.equal((await owner('/api/login',{email:ownerEmail,password})).status,200);
  const settings=await owner('/api/admin/mail/settings',{renewalDays:5,enabled:{welcome:false}});
  assert.equal(settings.status,200);
  assert.equal(settings.body.settings.enabled.welcome,false);
  const signUp=await customer('/api/auth/signup/send',{email:customerEmail});
  assert.equal(signUp.status,202);
  const code=delivered.at(-1).text.match(/Code: (\d{6})/)[1];
  assert.equal((await customer('/api/auth/signup/verify',{challenge:signUp.body.challenge,code,name:'Example Member',password})).status,200);
  assert.equal((await owner('/api/admin?section=Email')).body.mail.length,0);
  const empty=(await owner('/api/admin?section=Accounts&filter=empty&q=example%20member')).body;
  assert.equal(empty.accountPage.size,30);
  assert.equal(empty.users.length,1);
  const person=empty.users[0];
  assert.equal(person.order_count,0);
  assert.equal(person.trial_status,null);
  assert.ok(!Object.hasOwn(person,'password'));
  const preview=await owner('/api/admin/mail/customer?user='+person.id);
  assert.equal(preview.body.customer.email,customerEmail);
  const welcome=preview.body.options.find(option=>option.key.startsWith('welcome:'));
  assert.ok(welcome?.body.includes(person.reference));
  assert.ok(!preview.body.options.some(option=>/otp|password.reset/i.test(option.key)));
  assert.equal((await customer('/api/admin/mail/customer',{userId:person.id,key:welcome.key})).status,403);
  assert.equal((await owner('/api/admin/mail/customer',{userId:person.id,key:welcome.key})).status,202);
  assert.equal((await owner('/api/admin/mail/customer',{userId:person.id,key:welcome.key})).status,409);
  assert.equal((await owner('/api/admin?section=Email')).body.mail[0].recipient,customerEmail);
  assert.equal(delivered.length,1,'manual delivery is queued, not sent by the request');
  assert.equal((await customer('/api/trial',{country:'IE',device:'Android',planId:'monthly'})).status,201);
  assert.equal((await owner('/api/admin/trial',{id:person.id,action:'active',note:'Sign in to view setup instructions.'})).status,200);
  const trialUsers=(await owner('/api/admin?section=Accounts&filter=active-trial')).body.users;
  assert.equal(trialUsers[0].id,person.id);
  const details=await owner('/api/admin/account?user='+person.id);
  assert.equal(details.body.trial.status,'active');
  assert.equal(details.body.trial.plan_name,'Monthly');
  assert.equal((await customer('/api/admin/account?user='+person.id)).status,403);
  const summary=(await owner('/api/admin?section=Overview')).body;
  assert.equal(summary.overview.activeTrials,1);
  assert.equal(summary.stats.waiting,0);
  assert.equal(summary.stats.active,0);
  assert.equal(summary.overview.chatRecords,0);
  assert.deepEqual(Object.keys((await owner('/api/admin?section=Orders')).body).sort(),['orders','recordPage','user']);
  assert.equal((await owner('/api/admin?section=Accounts&filter=all&page=-1')).status,400);
});

test('the SMTP worker schedules and sends queued notifications immediately on wake', {timeout:3000}, async()=>{
  const db=await openStore(':memory:'), base=new URL('https://streamharbortv.com');
  const budget=createMailBudget(db,90);
  let received, onDone;
  const done=new Promise(resolve=>{onDone=resolve;});
  const from='StreamHarbor TV <support@example.test>';
  const stop=startMailWorker(db,{sendMail:async mail=>{received=mail;onDone();}},from,base,budget,
    ()=>queueMail(db,'trial-end:fixture','customer@example.test','StreamHarbor TV: Your trial has ended','Your trial has ended.'));
  try {
    await done;
    await stop();
    assert.equal(received.from,from);
    assert.equal(received.to,'customer@example.test');
    assert.match(received.html,/Your trial has ended/);
    assert.equal((await db.prepare('SELECT status FROM mail WHERE recipient=?').get(received.to)).status,'sent');
    assert.equal((await budget.status()).used,1);
  } finally {await stop();await db.close();}
});
