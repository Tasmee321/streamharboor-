import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploymentDatabase, deploymentOrigin } from '../src/deployment.js';
import { createApp } from '../src/server.js';

test('production requires an explicit HTTPS origin and persistent storage',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'streamharbor-hosting-'));
  try {
    const env={NODE_ENV:'production',APP_URL:'https://streamharbortv.com',APP_DATA_DIR:directory};
    assert.equal(deploymentOrigin(env).origin,env.APP_URL);
    assert.equal(deploymentOrigin({...env,APP_URL:'https://shop.example.test'}).origin,'https://shop.example.test');
    assert.equal(deploymentDatabase(env,'unused'),join(directory,'yasir.sqlite'));
    assert.throws(()=>deploymentOrigin({...env,APP_URL:'http://shop.example.test'}),/HTTPS/);
    assert.throws(()=>deploymentOrigin({NODE_ENV:'production'}),/APP_URL/);
    assert.throws(()=>deploymentDatabase({APP_URL:env.APP_URL},'unused'),/persistent disk/);
    assert.throws(()=>deploymentDatabase({...env,APP_DATA_DIR:join(directory,'missing')},'unused'),/persistent disk/);
    assert.throws(()=>deploymentDatabase({...env,APP_DATA_DIR:'relative'},'unused'),/persistent disk/);
  } finally { await rm(directory,{recursive:true,force:true}); }
});

test('a production restart keeps the owner and plan edits after deleting the bootstrap password',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'streamharbor-persistence-'));
  let server, local;
  const origin='https://streamharbortv.com';
  const env={NODE_ENV:'production',APP_URL:origin,APP_DATA_DIR:directory,OWNER_EMAIL:'owner@example.test'};
  const password='test-only-hosting-password';
  async function start(vars) {
    server=await createApp({env:vars,workers:false});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    local='http://127.0.0.1:'+server.address().port;
  }
  async function stop() {
    if(!server) return;
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    server=null;
  }
  const post=(route,body,cookie='')=>fetch(local+route,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  try {
    await assert.rejects(createApp({env,workers:false}),/New owner setup/);
    await start({...env,OWNER_PASSWORD:password});
    assert.equal((await fetch(local+'/api/health')).status,200);
    const login=await post('/api/login',{email:env.OWNER_EMAIL,password});
    assert.equal(login.status,200);
    const [session]=login.headers.getSetCookie();
    assert.match(session,/; Secure/);
    assert.equal((await post('/api/admin/plan',{id:'monthly',name:'Monthly',months:1,amount:1799,connections:1,enabled:true},session.split(';')[0])).status,200);
    await stop();

    await start(env);
    const boot=await fetch(local+'/api/bootstrap').then(response=>response.json());
    assert.equal(boot.plans.find(plan=>plan.id==='monthly').amount,1799);
    assert.equal((await post('/api/login',{email:env.OWNER_EMAIL,password})).status,200);
  } finally {
    await stop();
    await rm(directory,{recursive:true,force:true});
  }
});
