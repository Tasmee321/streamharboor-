import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { createOwnerAlerts } from '../src/alerts.js';
import { customerMailAction, queuedMail } from '../src/mail-templates.js';

const base='https://streamharbortv.com';

async function setup(context,env={}) {
  const db=await openStore(':memory:');
  context.after(()=>db.close());
  const mail=()=>db.prepare('SELECT message_key,recipient,subject,body FROM mail ORDER BY id').all();
  const setting=(key,value)=>db.prepare(`INSERT INTO store_settings(key,value) VALUES (?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key,value);
  return {db,mail,setting,alerts:createOwnerAlerts(db,base,env)};
}

test('owner inbox falls back from OWNER_EMAIL to the saved support address',async context=>{
  const {alerts,setting,mail}=await setup(context,{OWNER_EMAIL:'Owner@Example.test'});
  assert.equal(await alerts.recipient(),'owner@example.test');
  const first=await alerts.chat({subject:'guest:abc',sender:'Guest',text:'Is the trial still open?'});
  assert.equal(first.queued,true);
  assert.equal((await mail())[0].recipient,'owner@example.test');

  const bare=await setup(context);
  await bare.setting('supportEmail','Support@Example.test');
  assert.equal(await createOwnerAlerts(bare.db,base,{}).recipient(),'support@example.test');
  await bare.setting('supportEmail','not-an-address');
  assert.equal(await createOwnerAlerts(bare.db,base,{}).recipient(),'');
  assert.deepEqual(await createOwnerAlerts(bare.db,base,{}).chat({subject:'guest:abc',sender:'Guest',text:'Hello'}),
    {queued:false,reason:'no-recipient'});
});

test('chat alerts queue once per conversation per day and keep the inbox link',async context=>{
  const {alerts,mail}=await setup(context,{OWNER_EMAIL:'owner@example.test'});
  const start=Date.UTC(2026,0,15,12);
  context.mock.timers.enable({apis:['Date'],now:start});
  const send=(text,handoff=false)=>alerts.chat({subject:'user:u1',sender:'Tasmee',email:'buyer@example.test',text,handoff});
  assert.equal((await send('First question')).queued,true);
  assert.equal((await send('Second question')).reason,'throttled');
  const rows=await mail();
  assert.equal(rows.length,1);
  assert.equal(rows[0].message_key,'chat-alert:user:u1:'+new Date(start).toISOString().slice(0,10));
  assert.match(rows[0].body,/From: Tasmee <buyer@example\.test>/);
  assert.match(rows[0].body,/First question/);
  assert.match(rows[0].body,new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/tv/admin'));
  // Half an hour of repeated messages stays one mail, handoff included.
  context.mock.timers.tick(30*60*1000);
  assert.equal((await send('Still here?',true)).reason,'throttled');
  assert.equal((await mail()).length,1);
  // A new UTC day opens a new slot for the same conversation.
  context.mock.timers.tick(24*60*60*1000);
  assert.equal((await send('Later',true)).queued,true);
  const subjects=(await mail()).map(row=>row.subject);
  assert.deepEqual(subjects,['StreamHarbor TV: New chat message from Tasmee','StreamHarbor TV: Chat handoff requested']);
});

test('alert mail uses the admin inbox as its button and strips control characters',async context=>{
  const {alerts,mail}=await setup(context,{OWNER_EMAIL:'owner@example.test'});
  await alerts.chat({subject:'guest:q',sender:'Guest',text:'line one\nline\u0007 two',handoff:false});
  const [row]=await mail();
  assert.ok(!/[\u0000-\u0008]/.test(row.body));
  assert.doesNotMatch(row.subject,/\n/);
  assert.equal(customerMailAction(base,'chat-alert',row.body).href,base+'/tv/admin');
  const rendered=queuedMail({base,key:row.message_key,subject:row.subject,text:row.body});
  assert.match(rendered.html,/Open the admin inbox/);
  assert.match(rendered.html,/https:\/\/streamharbortv\.com\/tv\/admin/);
});
