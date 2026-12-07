import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/server.js';

test('owner can pause new requests and change country coverage without changing customer records',async t=>{
  const origin='http://127.0.0.1:3000', ownerEmail='settings-owner@example.test', password=randomUUID();
  const mailbox=new Map();
  const server=await createApp({env:{APP_URL:origin,REGIONS:'GB,IE',WHATSAPP_NUMBER:'+12025550123',OWNER_EMAIL:ownerEmail,OWNER_PASSWORD:password},
    path:':memory:',workers:false,mailClient:{sendMail:async mail=>mailbox.set(mail.to,mail)}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  function browser() {
    const cookies=new Map();
    return async (path,body)=>{
      const headers={cookie:[...cookies].map(entry=>entry.join('=')).join('; ')};
      if(body!==undefined) Object.assign(headers,{origin,'content-type':'application/json'});
      const response=await fetch(base+path,{headers,method:body===undefined?'GET':'POST',
        body:body===undefined?undefined:JSON.stringify(body)});
      for(const cookie of response.headers.getSetCookie()) {
        const [name,value]=cookie.split(';')[0].split('=');
        cookies.set(name,value);
      }
      return {status:response.status,body:await response.json()};
    };
  }
  async function register(email) {
    const customer=browser();
    const started=await customer('/api/auth/signup/send',{email});
    assert.equal(started.status,202);
    const code=mailbox.get(email).text.match(/Code: (\d{6})/)[1];
    assert.equal((await customer('/api/auth/signup/verify',{challenge:started.body.challenge,code,name:'Test customer',password:randomUUID()})).status,200);
    return customer;
  }
  const html=(path)=>fetch(base+path).then(response=>response.text());
  const owner=browser(), guest=browser();
  assert.equal((await owner('/api/login',{email:ownerEmail,password})).status,200);
  const first=await register('settings-customer@example.test');
  const second=await register('later-customer@example.test');
  const boot=(await first('/api/bootstrap')).body;
  assert.equal(boot.trialEnabled,true);
  assert.equal(boot.trialHours,72);
  assert.equal(boot.invoiceAssistance,true);
  assert.deepEqual(boot.regions,['GB','IE']);
  const monthly=boot.plans.find(plan=>plan.id==='monthly');
  const trial={planId:monthly.id,device:'Android',country:'IE'};
  const invoice={planId:monthly.id,country:'IE',expectedTotal:monthly.amount};
  assert.equal((await first('/api/trial',trial)).status,201);
  const list=(await owner('/api/admin?section=Trials')).body.trials;
  assert.equal((await owner('/api/admin/trial',{id:list[0].user_id,action:'active',note:'Follow the Android guide.'})).status,200);
  const active=(await first('/api/trial')).body.trial;
  assert.equal(active.status,'active');
  const originalInvoice=await first('/api/invoices/request',invoice);
  assert.equal(originalInvoice.status,201);

  const settings='/api/admin/settings';
  const paused={trialEnabled:false,trialHours:96,invoiceEnabled:false,whatsappEnabled:false,whatsappNumber:'',
    supportEmail:'support@example.test',autoAnswers:true,regionCodes:'pt\nnl, PT'};
  assert.equal((await second(settings,paused)).status,403);
  assert.equal((await owner(settings,{...paused,regionCodes:'GB, XX'})).status,400);
  assert.equal((await owner(settings,{...paused,trialHours:96.5})).status,400);
  assert.equal((await guest('/api/bootstrap')).body.trialEnabled,true);
  const saved=await owner(settings,paused);
  assert.equal(saved.status,200);
  assert.equal(saved.body.settings.regionCodes,'PT, NL');
  const publicState=(await guest('/api/bootstrap')).body;
  assert.equal(publicState.trialEnabled,false);
  assert.equal(publicState.trialHours,96);
  assert.equal(publicState.invoiceAssistance,false);
  assert.equal(publicState.whatsapp,'');
  assert.deepEqual(publicState.regions,['PT','NL']);
  assert.equal((await guest('/api/region/price?country=IE')).status,404);
  assert.deepEqual((await guest('/api/region/price?country=PT')).body,{currency:'EUR',rate:1});
  const pausedHome=await html('/');
  assert.match(pausedHome,/data-trial-hours="96"[^]*?data-trial-offer hidden/);
  assert.match(pausedHome,/href="#experience" data-trial-fallback>/);
  assert.match(await html('/trial'),/New free trial requests are currently paused/);
  assert.match(await html('/billing'),/New invoice requests are currently paused/);
  assert.equal((await second('/api/trial',{...trial,country:'NL'})).status,503);
  assert.equal((await second('/api/invoices/request',{...invoice,country:'NL'})).status,503);
  assert.equal((await second('/api/trial')).body.trial,null);
  assert.deepEqual((await first('/api/trial')).body.trial,active);
  assert.ok((await first('/api/account')).body.invoices.some(row=>row.id===originalInvoice.body.id));

  assert.equal((await owner(settings,{...paused,trialEnabled:true,invoiceEnabled:true})).status,200);
  const resumedHome=await html('/');
  assert.match(resumedHome,/data-t="trialTeaser">Request a 96-hour free trial/);
  assert.match(resumedHome,/href="\/trial" data-trial-offer><span data-t="planTrial">96-hour free trial/);
  assert.match(resumedHome,/data-trial-fallback hidden/);
  assert.doesNotMatch(resumedHome,/data-trial-offer hidden/);
  assert.equal((await second('/api/trial',trial)).status,400);
  assert.equal((await second('/api/invoices/request',invoice)).status,400);
  assert.equal((await second('/api/trial',{...trial,country:'NL'})).status,201);
  const newInvoice=await second('/api/invoices/request',{...invoice,country:'NL'});
  assert.equal(newInvoice.status,201);
  assert.equal(newInvoice.body.whatsapp,'');

  assert.equal((await owner(settings,{...paused,trialEnabled:true,invoiceEnabled:true,regionCodes:''})).status,200);
  const restored=(await guest('/api/bootstrap')).body;
  assert.deepEqual(restored.regions,['GB','IE']);
  assert.deepEqual((await first('/api/trial')).body.trial,active);
});
