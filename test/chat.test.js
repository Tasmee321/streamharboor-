import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/server.js';

async function chatFixture(t,extraEnv={}) {
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const origin='http://127.0.0.1:3000', email='chat-owner@example.test', password=randomUUID();
  const server=await createApp({env:{APP_URL:origin,OWNER_EMAIL:email,OWNER_PASSWORD:password,...extraEnv},path:':memory:',workers:false});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  function browser() {
    let cookie='';
    return async (path,body)=>{
      const headers={cookie};
      if (body) Object.assign(headers,{origin,'content-type':'application/json'});
      const res=await fetch(base+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
      cookie=res.headers.getSetCookie()[0]?.split(';')[0] || cookie;
      return {status:res.status,...await res.json()};
    };
  }
  const owner=browser();
  assert.equal((await owner('/api/login',{email,password})).status,200);
  return {guest:browser(),owner,stranger:browser(),chat:'/api/chat'};
}

test('assistant waits two seconds, records feedback, and queues one human handoff',async t=>{
  const {guest,owner,stranger,chat}=await chatFixture(t);
  const greeting=await guest(chat,{message:'Hi!'});
  assert.equal(greeting.messages.length,1);
  assert.equal(greeting.nextReplyIn,2000);
  t.mock.timers.tick(1999);
  assert.equal((await guest(chat)).messages.length,1);
  t.mock.timers.tick(1);
  const greeted=(await guest(chat)).messages.at(-1);
  assert.equal(greeted.topic,'greeting');
  assert.equal(greeted.can_resolve,0);
  assert.match(greeted.body,/Hi! In Quick Answers/);
  assert.doesNotMatch(greeted.body,/how can we help|what can i help/i);
  assert.equal((await guest(chat,{action:'feedback',replyId:greeted.id,solved:true})).status,404);
  const question=await guest(chat,{message:'How do I set up Fire TV?'});
  assert.equal(question.nextReplyIn,2000);
  t.mock.timers.tick(2000);
  const guide=(await guest(chat)).messages.at(-1);
  assert.equal(guide.href,'/help#fire');
  assert.equal(guide.can_resolve,1);
  assert.equal((await stranger(chat,{action:'feedback',replyId:guide.id,solved:false})).status,404);
  assert.equal((await guest(chat,{action:'feedback',replyId:guide.id,solved:false})).messages.at(-1).resolution,'unresolved');
  assert.equal((await guest(chat)).messages.at(-1).resolution,'unresolved');
  const handoff=await guest(chat,{action:'agent'});
  assert.equal(handoff.handoffPending,true);
  assert.equal(handoff.nextReplyIn,2000);
  assert.equal(handoff.messages.filter(message=>message.topic==='handoff').length,0);
  assert.equal((await guest(chat,{action:'topic',topic:'trial'})).status,409);
  assert.equal((await guest(chat,{action:'agent'})).messages.length,handoff.messages.length);
  const thread=(await owner('/api/admin/chat/queue')).threads[0];
  assert.equal(thread.handoff,1);
  t.mock.timers.tick(2000);
  const acknowledged=(await guest(chat)).messages.at(-1);
  assert.equal(acknowledged.topic,'handoff');
  assert.match(acknowledged.body,/Thank you for reaching out.*as soon as possible/);
  assert.doesNotMatch(acknowledged.body,/someone/i);
  assert.equal((await guest(chat,{message:'I have a Fire TV.'})).nextReplyIn,null);
  assert.equal((await owner('/api/admin/chat?thread='+thread.id,{message:'How can I help?'})).status,200);
  assert.equal((await guest(chat)).handoffPending,false);
  // A human is now handling the thread: the assistant stays quiet.
  const live=await guest(chat,{message:'Does this work on Android?'});
  assert.equal(live.nextReplyIn,null);
  t.mock.timers.tick(2000);
  assert.equal((await guest(chat)).messages.at(-1).sender,'visitor');
  assert.equal((await guest(chat,{action:'topic',topic:'trial'})).status,409);
  // Once the thread has been idle past the human reply window, the assistant returns.
  t.mock.timers.tick(30*60*1000+5000);
  await guest(chat,{message:'Does this work on Android?'});
  t.mock.timers.tick(2000);
  const android=(await guest(chat)).messages.at(-1);
  assert.equal(android.topic,'android');
  assert.equal((await guest(chat,{action:'feedback',replyId:android.id,solved:true})).messages.at(-1).resolution,'solved');
  assert.equal((await owner('/api/admin')).overview.openChats,0);
});

test('Quick Answers and typed questions use the actual countries, trial duration and device guides',async t=>{
  const {guest,owner,chat}=await chatFixture(t,{REGIONS:'PK,GB,AE'});
  const settings={whatsappNumber:'',whatsappEnabled:false,invoiceEnabled:true,autoAnswers:true,trialHours:96};
  assert.equal((await owner('/api/admin/settings',settings)).status,200);
  assert.equal((await guest(chat,{action:'topic',topic:'unlisted'})).status,400);
  const reply=async (request,expectedTopic)=>{
    const queued=await guest(chat,request);
    assert.equal(queued.status,200);
    assert.equal(queued.nextReplyIn,2000);
    assert.equal(queued.messages.at(-1).sender,'visitor');
    t.mock.timers.tick(2000);
    const answer=(await guest(chat)).messages.at(-1);
    assert.equal(answer.topic,expectedTopic);
    assert.equal(answer.can_resolve,1);
    return answer;
  };
  const countries=await reply({action:'topic',topic:'countries'},'countries');
  assert.match(countries.body,/Supported countries: Pakistan, United Kingdom, and United Arab Emirates\./);
  assert.doesNotMatch(countries.body,/United States|Canada|Germany/);
  assert.equal(countries.href,'/regions');
  assert.equal((await reply({message:'Can I use it in Pakistan?'},'countries')).href,'/regions');
  assert.equal((await reply({message:'Canada mei chalay ga?'},'countries')).href,'/regions');
  const trial=await reply({message:'Free trail kitna time milta hai?'},'trial');
  assert.match(trial.body,/96 hours from activation.*one per account.*No card/);
  assert.equal(trial.href,'/trial');
  const germanTrial=await reply({action:'topic',topic:'trial',language:'de'},'trial');
  assert.match(germanTrial.body,/96 Stunden/);
  assert.equal((await reply({message:'Andorid ma setup kaise karun?'},'android')).href,'/help#android');
  assert.equal((await reply({action:'topic',topic:'apple'},'apple')).href,'/help#ios');
  const both=await reply({message:'Does the app work on Android and iOS?'},'mobile');
  assert.match(both.body,/Google Play.*App Store/);
  assert.equal(both.href,'/devices');
  const unhandled=await reply({message:'A question outside the store topics'},'received');
  assert.match(unhandled.body,/Quick Answers.*No below/);
  assert.doesNotMatch(unhandled.body,/how can we help|could you tell me/i);
  const liveInvoice=await reply({message:'How can I get an invoice?'},'invoice');
  assert.match(liveInvoice.body,/Live Chat/);
  assert.doesNotMatch(liveInvoice.body,/WhatsApp/);
  assert.equal((await owner('/api/admin/settings',{...settings,regionCodes:'PT, NL',trialEnabled:false,invoiceEnabled:false})).status,200);
  assert.match((await reply({action:'topic',topic:'countries'},'countries')).body,/Supported countries: Portugal and Netherlands\./);
  assert.match((await reply({message:'Can I try a free trial?'},'trial')).body,/New free trial requests are currently paused/);
  assert.match((await reply({message:'Prepare an invoice for me'},'invoice')).body,/New invoice requests are currently paused/);
  assert.equal((await owner('/api/admin/settings',{...settings,autoAnswers:false})).status,200);
  assert.equal((await guest('/api/bootstrap')).autoAnswers,false);
  assert.equal((await guest(chat,{action:'topic',topic:'countries'})).status,409);
  assert.equal((await guest(chat,{message:'An invoice question for the team'})).nextReplyIn,null);
});

test('typing presence and explicit read receipts stay in the selected conversation',async t=>{
  const {guest,owner,stranger,chat}=await chatFixture(t);
  const first=await guest(chat,{message:'Visitor A needs help.'});
  const visitorMessage=first.messages[0];
  assert.equal(visitorMessage.read,false);
  const second=await stranger(chat,{message:'Visitor B needs help.'});
  const otherMessage=second.messages[0];
  const {threads}=await owner('/api/admin/chat/queue');
  const firstThread='/api/admin/chat?thread='+threads.find(row=>row.body==='Visitor A needs help.').id;
  const secondThread='/api/admin/chat?thread='+threads.find(row=>row.body==='Visitor B needs help.').id;
  assert.equal((await stranger(firstThread,{seen:visitorMessage.id})).status,403);
  assert.equal((await owner(firstThread)).visitorTyping,false);
  assert.equal((await guest(chat)).messages[0].read,false,'Fetching a thread must not mark the message read.');

  assert.equal((await guest('/api/chat/typing',{typing:true})).status,200);
  assert.equal((await owner(firstThread)).visitorTyping,true);
  assert.equal((await owner(secondThread)).visitorTyping,false);
  assert.equal((await owner(firstThread,{typing:true})).status,200);
  assert.equal((await guest(chat)).staffTyping,true);
  assert.equal((await stranger(chat)).staffTyping,false);
  t.mock.timers.tick(6501);
  assert.equal((await guest(chat)).staffTyping,false);
  assert.equal((await owner(firstThread)).visitorTyping,false);

  assert.equal((await owner(firstThread,{seen:otherMessage.id})).status,404);
  assert.equal((await owner(firstThread,{seen:visitorMessage.id})).status,200);
  assert.equal((await guest(chat)).messages[0].read,true);
  assert.equal((await stranger(chat)).messages[0].read,false);

  assert.equal((await owner(firstThread,{typing:true})).status,200);
  const reply=await owner(firstThread,{message:'Human support reply.'});
  const staffMessage=reply.messages.at(-1);
  assert.equal(staffMessage.read,false);
  assert.equal((await guest(chat)).staffTyping,false);
  assert.equal((await guest('/api/chat/unread')).unread,1);
  assert.equal((await stranger('/api/chat/read',{seen:staffMessage.id})).status,404);
  assert.equal((await guest('/api/chat/read',{seen:visitorMessage.id})).status,404);
  assert.equal((await owner(firstThread)).messages.at(-1).read,false);
  assert.equal((await guest('/api/chat/read',{seen:staffMessage.id})).unread,0);
  assert.equal((await owner(firstThread)).messages.at(-1).read,true);

  await guest('/api/chat/typing',{typing:true});
  assert.equal((await owner(firstThread)).visitorTyping,true);
  await guest(chat,{message:'Thanks for the help.'});
  assert.equal((await owner(firstThread)).visitorTyping,false);
});

test('a human reply cancels the queued auto answer and mutes the assistant',async t=>{
  const {guest,owner,chat}=await chatFixture(t);
  await guest(chat,{message:'How do I set up Fire TV?'});
  const thread=(await owner('/api/admin/chat/queue')).threads[0];
  // Agent answers before the 2s typing delay elapses.
  assert.equal((await owner('/api/admin/chat?thread='+thread.id,{message:'Hi, Tasmee here. Which device do you use?'})).status,200);
  t.mock.timers.tick(2000);
  const view=await guest(chat);
  assert.equal(view.nextReplyIn,null);
  assert.equal(view.messages.at(-1).sender,'staff');
  assert.equal(view.messages.at(-1).body,'Hi, Tasmee here. Which device do you use?');
  assert.equal(view.messages.some(message=>message.topic),false,'Queued assistant answer must be dropped');
  const followUp=await guest(chat,{message:'I use a Fire TV Stick.'});
  assert.equal(followUp.nextReplyIn,null);
  t.mock.timers.tick(3000);
  assert.equal((await guest(chat)).messages.at(-1).body,'I use a Fire TV Stick.');
  // Quiet past the human reply window: assistant resumes.
  t.mock.timers.tick(30*60*1000+5000);
  await guest(chat,{message:'How do I set up Fire TV?'});
  t.mock.timers.tick(2000);
  assert.equal((await guest(chat)).messages.at(-1).href,'/help#fire');
});
