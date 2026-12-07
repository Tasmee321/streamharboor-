import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploymentDatabase, deploymentOrigin } from '../src/deployment.js';
import { createApp } from '../src/server.js';

test('the CommonJS entry starts the production server when a loader requires it', { timeout:10000 }, async t=>{
  const directory=await mkdtemp(join(tmpdir(),'streamharbor-lsnode-'));
  const env={ NODE_ENV:'production', HOST:'127.0.0.1', PORT:'0', APP_URL:'https://streamharbortv.com',
    APP_DATA_DIR:directory, OWNER_EMAIL:'owner@example.test', OWNER_PASSWORD:randomUUID(), SystemRoot:process.env.SystemRoot };
  const child=spawn(process.execPath,['--input-type=commonjs','-e','require("./src/hostinger.cjs")'],
    { env, stdio:['ignore','pipe','pipe'], windowsHide:true });
  const exited=new Promise(resolve=>child.once('close',resolve));
  t.after(async()=>{
    if (child.exitCode===null && child.signalCode===null) child.kill();
    await exited;
    await rm(directory,{recursive:true,force:true});
  });
  const port=await new Promise((resolve,reject)=>{
    let log='', errors='';
    child.on('error',reject);
    child.stderr.on('data',chunk=>{ errors+=chunk; });
    child.on('close',code=>reject(new Error('Entry process exited: '+code+'\n'+errors)));
    child.stdout.on('data',chunk=>{
      log+=chunk;
      const match=/listening on 127\.0\.0\.1:(\d+) for /.exec(log);
      if (match) resolve(Number(match[1]));
    });
  });
  const reply=await fetch('http://127.0.0.1:'+port+'/api/health');
  assert.equal(reply.status,200);
  assert.deepEqual(await reply.json(),{up:true});
});

test('the discovery endpoints and public page HTML expose only public content', async t=>{
  const server=await createApp({env:{APP_URL:'https://streamharbortv.com',OWNER_EMAIL:'owner@example.test',
    OWNER_PASSWORD:randomUUID()},path:':memory:',workers:false});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const [home,plan,robots,sitemap,guide,admin,image]=await Promise.all(
    ['/','/plans','/robots.txt','/sitemap.xml','/llms.txt','/admin','/media/arena-mobile-v1.webp'].map(path=>fetch(url+path)));
  const index=await home.text();
  const stylesheet=index.match(/href="(\/assets\/[a-f0-9]{12}\/cinema\.css)"/)[1];
  const script=index.match(/src="(\/assets\/[a-f0-9]{12}\/app\.js)"/)[1];
  assert.equal(stylesheet.split('/').slice(0,-1).join('/'),script.split('/').slice(0,-1).join('/'));
  const css=await fetch(url+stylesheet);
  assert.match(css.headers.get('cache-control'),/immutable/);
  await css.text();
  const module=await fetch(new URL('./i18n.js',url+script));
  assert.equal(module.status,200);
  await module.text();
  const favicon=await fetch(url+'/favicon.png');
  assert.equal(favicon.headers.get('content-type'),'image/png');
  const png=Buffer.from(await favicon.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[120,120]);
  const ld=JSON.parse(index.match(/<script type="application\/ld\+json">(.*)<\/script>/)[1]);
  assert.equal(ld['@graph'][0].name,'StreamHarbor TV');
  assert.equal(ld['@graph'][0].contactPoint.url,'https://streamharbortv.com/contact');
  assert.equal(ld['@graph'].find(item=>item['@type']==='Service').offers[0].priceCurrency,'EUR');
  assert.match(home.headers.get('link'),/\/llms\.txt>; rel="alternate"/);
  const planHtml=await plan.text();
  assert.match(planHtml,/<h1>IPTV passes and pricing<\/h1>/);
  assert.match(planHtml,/€\d+\.\d{2}/);
  assert.match(await robots.text(),/Sitemap: https:\/\/streamharbortv.com\/sitemap.xml/);
  const xml=await sitemap.text();
  assert.match(xml,/<loc>https:\/\/streamharbortv.com\/plans<\/loc>/);
  assert.doesNotMatch(xml,/\/(?:api|admin|account|checkout)<\/loc>/);
  assert.match(await guide.text(),/^# StreamHarbor TV/);
  assert.match(await admin.text(),/name="robots" content="noindex"/);
  assert.equal(image.status,200);
  assert.match(image.headers.get('cache-control'),/immutable/);
  await image.arrayBuffer();
});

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
