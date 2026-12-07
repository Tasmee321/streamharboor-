import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/server.js';

test('customer review is private until owner approval and can be withdrawn', async t=>{
  const origin='http://127.0.0.1:3000', owner='review-owner@example.test', password=randomUUID();
  const received=[];
  const server=await createApp({path:':memory:',workers:false,env:{APP_URL:origin,OWNER_EMAIL:owner,OWNER_PASSWORD:password},
    mailClient:{sendMail:async mail=>received.push(mail)}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const address='http://127.0.0.1:'+server.address().port;
  async function request(path,{body,cookie}={}) {
    const headers=cookie?{cookie}:{};
    if (body) Object.assign(headers,{origin,'content-type':'application/json'});
    return fetch(address+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
  }
  const getCookie=response=>response.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await request('/api/account/review')).status,401);
  const email='review-customer@example.test';
  const challenge=(await (await request('/api/auth/signup/send',{body:{email}})).json()).challenge;
  const code=received[0].text.match(/Code: (\d{6})/)[1];
  const customer=getCookie(await request('/api/auth/signup/verify',{body:{challenge,code,name:'Fixture Customer',password}}));
  const administrator=getCookie(await request('/api/login',{body:{email:owner,password}}));
  const message={name:'Harbor customer',rating:4,body:'The <screen> setup guide was useful.',consent:true};
  assert.equal((await request('/api/account/review',{cookie:customer,body:message})).status,403);
  assert.equal((await request('/api/admin/reviews',{cookie:customer})).status,403);
  assert.equal((await request('/api/trial',{cookie:customer,body:{country:'IE',device:'Android'}})).status,201);
  const {trials}=await (await request('/api/admin',{cookie:administrator})).json();
  assert.equal((await request('/api/admin/trial',{cookie:administrator,body:{id:trials[0].user_id,action:'active',note:'Open the device guide.'}})).status,200);
  assert.equal((await request('/api/account/review',{cookie:customer,body:{...message,consent:false}})).status,400);
  assert.equal((await request('/api/account/review',{cookie:customer,body:message})).status,200);
  assert.doesNotMatch(await (await request('/')).text(),/setup guide was useful/);
  const queue=async()=>(await (await request('/api/admin/reviews',{cookie:administrator})).json()).reviews;
  const [first]=await queue();
  assert.equal(first.state,'pending');
  assert.equal((await request('/api/account/review',{cookie:customer,body:{...message,rating:5}})).status,200);
  assert.equal((await request('/api/admin/reviews',{cookie:administrator,body:{id:first.id,revision:first.revision,state:'published'}})).status,409);
  const [latest]=await queue();
  assert.equal((await request('/api/admin/reviews',{cookie:administrator,body:{id:latest.id,revision:latest.revision,state:'published'}})).status,200);
  const homepage=await (await request('/')).text();
  assert.match(homepage,/The &lt;screen&gt; setup guide was useful/);
  assert.match(homepage,/aria-label="5 out of 5 stars"/);
  assert.doesNotMatch(homepage,/review-customer@example.test|Fixture Customer/);
  assert.equal((await request('/api/account/review',{cookie:customer,body:{action:'withdraw'}})).status,200);
  assert.doesNotMatch(await (await request('/')).text(),/setup guide was useful/);
  assert.equal((await queue()).length,0);
});
