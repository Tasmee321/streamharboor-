import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';
import { passwordHash } from '../src/services.js';

const origin='http://127.0.0.1:3000';
const ownerEmail='owner@example.test', memberEmail='member@example.test';
const memberId='member-one', otherId='member-two', supportId='support-one';
const account='/api/admin/account?user='+memberId;

async function fixture(t,key) {
  const directory=await mkdtemp(join(tmpdir(),'streamharbor-operations-'));
  const path=join(directory,'fixture.sqlite');
  const db=await openStore(path), password=randomUUID(), hash=await passwordHash(password);
  const server=await createApp({env:{APP_URL:origin,OWNER_EMAIL:ownerEmail,OWNER_PASSWORD:password,ACCESS_DETAILS_KEY:key},path,workers:false,
    mailClient:{verify:async()=>{},sendMail:async()=>assert.fail('Admin requests should queue mail, not send it synchronously.')}});
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    await db.close();
    await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:35});
  });
  for(const row of [[memberId,'Example Member',memberEmail,'customer'],[otherId,'Second Member','second@example.test','customer'],
    [supportId,'Support Member','help@example.test','support']]) {
    await db.prepare('INSERT INTO users(id,name,email,password,role) VALUES (?,?,?,?,?)').run(...row.slice(0,3),hash,row[3]);
  }
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const local='http://127.0.0.1:'+server.address().port;
  function session() {
    let cookie='';
    return async (route,body)=>{
      const reply=await fetch(local+route,{method:body===undefined?'GET':'POST',
        headers:{cookie,...(body===undefined?{}:{origin,'content-type':'application/json'})},
        body:body===undefined?undefined:JSON.stringify(body)});
      cookie=reply.headers.getSetCookie()[0]?.split(';')[0] || cookie;
      return {status:reply.status,headers:reply.headers,body:await reply.json()};
    };
  }
  async function login(email) {
    const request=session();
    assert.equal((await request('/api/login',{email,password})).status,200);
    return request;
  }
  return {db,login};
}

test('owner workspace isolates notes, emails and secure access through the full customer lifecycle',async t=>{
  const {db,login}=await fixture(t,randomBytes(32).toString('base64'));
  const [owner,member,other,support]=await Promise.all([ownerEmail,memberEmail,'second@example.test','help@example.test'].map(login));
  const state=(await owner(account)).body;
  assert.equal(state.account.email,memberEmail);
  assert.equal(state.privateAccessConfigured,true);
  assert.equal((await support(account)).status,403);
  assert.equal((await member(account)).status,403);
  assert.equal((await owner('/api/admin/integrations')).body.checks.find(check=>check.label==='Secure login delivery').state,'configured');
  const note='Agreed price €17.45; billing notes stay private.';
  assert.equal((await owner('/api/admin/account/notes',{userId:memberId,note})).status,200);
  assert.equal((await owner('/api/admin/account/notes',{userId:memberId,note:'Setup password=do-not-save'})).status,400);
  assert.equal((await owner(account)).body.notes.note,note);
  assert.doesNotMatch(JSON.stringify((await member('/api/account')).body),/Agreed price|billing notes/);

  const thread='/api/admin/chat?thread='+memberId;
  assert.equal((await owner(thread)).status,200);
  assert.equal((await owner(thread,{message:'Hello! I can help with your setup.'})).status,200);
  assert.equal((await owner(thread,{message:'Private password: not for chat'})).status,400);
  assert.equal((await owner(account)).body.chatRecords,1);
  assert.match(JSON.stringify((await member('/api/chat')).body),/Hello! I can help/);
  assert.doesNotMatch(JSON.stringify((await other('/api/chat')).body),/I can help/);

  const bill={userId:memberId,planId:'monthly',country:'GB',amount:1745,message:'Your agreed price.'};
  assert.equal((await support('/api/admin/account/invoice',bill)).status,403);
  const invoice=await owner('/api/admin/account/invoice',bill);
  assert.equal(invoice.status,201);
  assert.match(invoice.body.id,/^INV-[A-F0-9]{12}$/);
  assert.equal((await owner('/api/admin/account/invoice',bill)).status,409);
  assert.equal((await member('/api/account')).body.invoices[0].amount,1745);
  assert.equal((await member('/api/bootstrap')).body.plans.find(p=>p.id==='monthly').amount,1299);

  const emailPath='/api/admin/mail/customer';
  const options=(await owner(emailPath+'?user='+memberId)).body.options;
  const pending=options.find(option=>option.key==='invoice-pending:'+invoice.body.id);
  assert.equal(pending.actionUrl,origin+'/account#invoices');
  assert.doesNotMatch(pending.editableBody,/https?:\/\//);
  const draft={userId:memberId,key:pending.key,subject:'Invoice payment reminder',body:'Please use your invoice reference.'};
  assert.equal((await owner(emailPath,{...draft,subject:'Subject\r\nBcc: bad@example.test'})).status,400);
  assert.equal((await owner(emailPath,{...draft,body:'Use https://example.test/'})).status,400);
  assert.equal((await owner(emailPath,{...draft,userId:otherId})).status,409);
  assert.equal((await owner(emailPath,{...draft,to:'other@example.test'})).status,202);
  const edited=await db.prepare('SELECT recipient,subject,body FROM mail WHERE subject=?').get(draft.subject);
  assert.deepEqual({...edited},{recipient:memberEmail,subject:draft.subject,body:draft.body+'\n\n'+pending.actionUrl});

  const details='Player login fixture: '+randomUUID(), trialDetails='Trial login fixture: '+randomUUID();
  const trial={id:memberId,action:'active',create:true,device:'Android',country:'GB',details:trialDetails};
  assert.equal((await support('/api/admin/trial',trial)).status,403);
  const start=Date.now();
  assert.equal((await owner('/api/admin/trial',trial)).status,200);
  assert.equal((await owner('/api/admin/trial',trial)).status,409);
  const trialInfo=(await member('/api/account')).body.trial;
  assert.equal(trialInfo.has_private_details,true);
  assert.ok(Date.parse(trialInfo.expires_at)-start>=72*3_600_000);
  assert.ok(Date.parse(trialInfo.expires_at)-Date.now()<=72*3_600_000);
  assert.deepEqual((await member('/api/account/access?scope=trial')).body,{details:trialDetails});
  assert.equal((await other('/api/account/access?scope=trial')).status,404);

  assert.equal((await owner('/api/admin/invoice/paid',{id:invoice.body.id,received:false})).status,400);
  const payment=await owner('/api/admin/invoice/paid',{id:invoice.body.id,received:true});
  assert.equal(payment.status,200);
  const orderId=payment.body.orderId, reveal='/api/account/access?scope=order&order='+orderId;
  assert.equal((await owner('/api/admin/activate',{id:orderId,access:'https://example.test/?access_token=fixture'})).status,400);
  assert.equal((await owner('/api/admin/activate',{id:orderId,details})).status,200);
  assert.equal((await owner('/api/admin/activate',{id:orderId,details})).status,409);
  const revealReply=await member(reveal);
  assert.equal(revealReply.headers.get('cache-control'),'no-store');
  assert.deepEqual(revealReply.body,{details});
  assert.equal((await other(reveal)).status,404);
  assert.equal((await owner(reveal)).status,404);
  assert.equal((await member('/api/account')).body.orders[0].has_private_details,1);
  const stored=await db.prepare('SELECT scope,sealed FROM private_access_details WHERE user_id=?').all(memberId);
  assert.equal(stored.length,2);
  for(const row of stored) assert.doesNotMatch(row.sealed,/Player login fixture|Trial login fixture/);
  const mail=await db.prepare('SELECT message_key,body FROM mail WHERE recipient=?').all(memberEmail);
  assert.ok(mail.some(row=>row.message_key==='active:'+orderId));
  assert.ok(mail.some(row=>row.message_key==='receipt:'+orderId));
  for(const row of mail) {
    assert.ok(!row.body.includes(details) && !row.body.includes(trialDetails) && !row.body.includes(note));
  }
  assert.doesNotMatch(JSON.stringify((await owner(account)).body),/Player login fixture|Trial login fixture/);
  await db.prepare("UPDATE private_access_details SET sealed=? WHERE scope='order' AND user_id=?")
    .run(stored.find(row=>row.scope==='trial').sealed,memberId);
  assert.equal((await member(reveal)).status,503);
  assert.equal((await owner('/api/admin/refund',{id:orderId,refundedOffline:true})).status,200);
  assert.equal((await member(reveal)).status,404);

  assert.equal((await owner('/api/admin/account/delete',{userId:memberId,reference:'WRONG'})).status,400);
  assert.equal((await owner('/api/admin/account/delete',{userId:memberId,reference:state.account.reference})).status,200);
  assert.equal((await member('/api/account')).status,401);
  assert.equal((await owner(account)).status,404);
  assert.equal((await owner(thread)).status,404);
  assert.equal((await owner(emailPath+'?user='+memberId)).status,404);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM private_access_details WHERE user_id=?').get(memberId)).n,0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM mail WHERE recipient=?').get(memberEmail)).n,0);
  assert.equal((await db.prepare('SELECT amount FROM orders WHERE id=?').get(orderId)).amount,1745);
  assert.equal((await db.prepare('SELECT status FROM invoice_requests WHERE id=?').get(invoice.body.id)).status,'closed');
});

test('missing private-access key disables only encrypted delivery, not the shop or plain setup instructions',async t=>{
  const {login}=await fixture(t);
  const owner=await login(ownerEmail);
  assert.equal((await owner('/api/health')).status,200);
  assert.equal((await owner(account)).body.privateAccessConfigured,false);
  const trial={id:memberId,action:'active',create:true,device:'Android',country:'GB'};
  assert.equal((await owner('/api/admin/trial',{...trial,details:'test-only'})).status,503);
  assert.equal((await owner('/api/admin/trial',{...trial,note:'Check the device setup guide.'})).status,200);
});
