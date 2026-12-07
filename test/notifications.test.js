import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, transaction } from '../src/store.js';
import { createNotifications, notificationEvents } from '../src/notifications.js';
import { otpMail, queuedMail } from '../src/mail-templates.js';

const base='https://streamharbortv.com';
const now=Date.UTC(2026,11,8,12);
const hour=3_600_000;
const iso=(ms)=>new Date(ms).toISOString();
function requireOk(condition,status,message) {
  if(!condition) throw Object.assign(new Error(message),{status});
}

async function setup(context) {
  const db=await openStore(':memory:');
  context.after(()=>db.close());
  const notifications=createNotifications(db,base,requireOk);
  const member=(id,role='customer')=>db.prepare('INSERT INTO users(id,name,email,role) VALUES(?,?,?,?)')
    .run(id,'Customer '+id,id+'@example.test',role);
  const order=(id,user,status,expiry,mode='support-invoice')=>db.prepare(`INSERT INTO orders
    (id,user_id,plan_id,plan_name,months,amount,connections,mode,status,expires_at,access_url,setup_note)
    VALUES (?,?,'monthly','Monthly',1,1299,1,?,?,?,'https://secret.example.test/access','Private setup note')`)
    .run(id,user,mode,status,expiry);
  const trial=(user,status,expiry)=>db.prepare(`INSERT INTO trials(user_id,status,device,country,expires_at,note)
    VALUES (?,?,'Smart TV','IE',?,'Private trial note')`).run(user,status,expiry);
  const mail=()=>db.prepare('SELECT message_key,recipient,subject,body FROM mail ORDER BY message_key').all();
  return {db,notifications,member,order,trial,mail};
}

test('notification settings are owner inputs for service events, never for sign-in codes',async context=>{
  const {db,notifications,mail}=await setup(context);
  const defaults=await notifications.settings();
  assert.equal(defaults.renewalDays,3);
  assert.deepEqual(defaults.enabled,Object.fromEntries(notificationEvents.map(event=>[event.id,true])));
  for(const input of [{renewalDays:0},{renewalDays:31},{enabled:{'password-reset':false}},{enabled:{welcome:'false'}},null]) {
    await assert.rejects(notifications.save(input),{status:400});
  }
  assert.equal(await notifications.automatic('welcome:a','a@example.test','Welcome','Ready'),true);
  await notifications.save({renewalDays:5,enabled:{welcome:false,'trial-start':false}});
  await notifications.save({enabled:{refund:false}});
  assert.equal((await notifications.settings()).renewalDays,5);
  assert.equal((await notifications.settings()).enabled.welcome,false);
  assert.equal((await notifications.settings()).enabled.refund,false);
  assert.equal(await notifications.automatic('welcome:b','b@example.test','Welcome','Ready'),false);
  assert.equal(await notifications.automatic('trial-decision:b','b@example.test','StreamHarbor TV: Your trial is ready','Ready'),false);
  assert.equal(await notifications.automatic('trial-decision:c','c@example.test','StreamHarbor TV: Trial request update','Declined'),true);
  assert.equal(await notifications.automatic('otp:d','d@example.test','Invalid', 'No reset codes in the queue'),false);
  assert.deepEqual((await mail()).map(item=>item.message_key),['trial-decision:c','welcome:a']);
  await db.prepare("UPDATE store_settings SET value='broken' WHERE key='notifications'").run();
  assert.deepEqual(await notifications.settings(),defaults);
});

test('automation queues renewal and recent trial-end once, without reviving old or inactive records',async context=>{
  const {notifications,member,order,trial,mail}=await setup(context);
  for(const id of ['active','recent','old','pending','future']) await member(id);
  await order('due','active','active',iso(now+48*hour));
  await order('outside-window','active','active',iso(now+96*hour),'stripe');
  await order('not-live','active','paid',iso(now+hour));
  await order('invalid-mode','active','active',iso(now+hour),'legacy');
  await order('already-ended','active','active',iso(now-hour));
  await trial('recent','active',iso(now-hour));
  await trial('old','active',iso(now-25*hour));
  await trial('pending','pending',iso(now-hour));
  await trial('future','active',iso(now+hour));
  assert.deepEqual(await notifications.schedule(now),{renewals:1,trials:1});
  assert.deepEqual(await notifications.schedule(now),{renewals:0,trials:0});
  const messages=await mail();
  assert.deepEqual(messages.map(item=>item.message_key),['expiry:due','trial-end:recent']);
  assert.match(messages[0].body,/Order reference: SH-ORD-[0-9A-F]{16}/);
  assert.match(messages[0].body,/Nothing is charged automatically/);
  assert.match(messages[1].subject,/Your trial has ended/);
  assert.ok(messages.every(item=>item.body.includes(base+'/plans') && !/secret\.example|Private/.test(item.body)));
  await notifications.save({renewalDays:5,enabled:{'trial-end':false}});
  assert.deepEqual(await notifications.schedule(now+2*hour),{renewals:1,trials:0});
  assert.equal((await mail()).some(item=>item.message_key==='trial-end:future'),false);
});

test('manual previews are customer-scoped, state-aware, and cannot send a reset code',async context=>{
  const {db,notifications,member,order,trial,mail}=await setup(context);
  await member('one');
  await member('two');
  await member('support','support');
  await order('annual','one','active',iso(now+30*hour));
  await order('stale','one','active',iso(now-hour));
  await order('other','two','paid',null);
  await trial('one','active',iso(now+hour));
  const snapshot=await notifications.customer('one',now);
  const choices=snapshot.options.map(option=>option.key).sort();
  assert.equal(snapshot.customer.email,'one@example.test');
  assert.deepEqual(choices,['active:annual','expiry:annual','pass-ended:stale','receipt:annual','receipt:stale','trial-start:one','welcome:one']);
  assert.ok(snapshot.options.every(option=>!option.body.includes('Private') && !option.body.includes('secret.example')));
  await assert.rejects(notifications.customer('support',now),{status:404});
  await assert.rejects(notifications.manual('one','receipt:other',now),{status:409});
  await assert.rejects(notifications.manual('one','password-reset:one',now),{status:409});
  await db.prepare("UPDATE orders SET status='refunded' WHERE id='annual'").run();
  await assert.rejects(notifications.manual('one','active:annual',now),{status:409});
  assert.deepEqual(await mail(),[]);

  await notifications.automatic('welcome:one','one@example.test','Welcome','Your account is ready.');
  const send=(key,at)=>transaction(db,()=>notifications.manual('one',key,at));
  await assert.rejects(send('welcome:one',now),{status:409});
  assert.deepEqual(await send('refund:annual',now),{queued:true});
  await assert.rejects(send('refund:annual',now+100),{status:409});
  await assert.rejects(send('refund:annual',now+hour),{status:409});
  await db.prepare("UPDATE mail SET status='sent' WHERE message_key GLOB 'refund:manual:*'").run();
  await assert.rejects(send('refund:annual',now+100),{status:409});
  assert.deepEqual(await send('refund:annual',now+hour),{queued:true});
  const queued=(await mail()).filter(item=>item.message_key.startsWith('refund:manual:'));
  assert.equal(queued.length,2);
  assert.ok(queued.every(item=>item.recipient==='one@example.test' && item.subject.includes('refunded')));
});

test('transactional emails keep authenticated links and cannot turn preview text into HTML',()=>{
  const manual=queuedMail({base,key:'trial-end:manual:fixture',subject:'Trial ended',
    text:'Your trial ended.\n<script>unsafe</script>\n'+base+'/plans'});
  assert.match(manual.html,/Your trial has ended/);
  assert.ok(manual.html.includes('href="'+base+'/plans"'));
  assert.ok(manual.html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
  assert.ok(!manual.html.includes('<script>'));
  const reference='SH-ORD-0123456789ABCDEF';
  const confirmation=base+'/order-confirmation?order='+reference;
  const receipt=queuedMail({base,key:'receipt:manual:fixture',subject:'Payment confirmed',
    text:'Your order is confirmed.\nhttps://wrong.example.test/order-confirmation?order='+reference+'\n'+confirmation});
  assert.ok(receipt.html.includes('href="'+confirmation+'"'));
  assert.ok(!receipt.html.includes('href="https://wrong.example.test'));
  const otp=otpMail({base,purpose:'reset',code:'928614',minutes:10});
  assert.match(otp.text,/Code: 928614/);
  assert.match(otp.text,/expires in 10 minutes/);
  assert.match(otp.subject,/Reset your password/);
});
