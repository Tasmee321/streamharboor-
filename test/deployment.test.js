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
  const sceneModule=await fetch(new URL('./storefront-content.js',url+script));
  assert.equal(sceneModule.status,200);
  assert.match(sceneModule.headers.get('cache-control'),/immutable/);
  await sceneModule.text();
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
  const publicText=await Promise.all(['/faq','/devices','/help','/billing','/trial'].map(path=>fetch(url+path).then(response=>response.text())));
  assert.match(publicText[0],/<h2>Do passes renew automatically\?<\/h2>/);
  assert.match(publicText[1],/href="\/help#smart"/);
  assert.match(publicText[2],/id="smart"><h2>Samsung, LG and other smart TVs/);
  assert.match(publicText[3],/No online payment is taken here/);
  assert.match(publicText[4],/free trial lasts 72 hours from approval/);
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

test('the branding homepage and policies are public without JavaScript or a session',async t=>{
  const origin='https://streamharbortv.com';
  const server=await createApp({env:{APP_URL:origin,OWNER_EMAIL:'owner@example.test',
    OWNER_PASSWORD:randomUUID()},path:':memory:',workers:false});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const paths=['/','/privacy','/terms','/refunds'];
  const replies=await Promise.all(paths.map(path=>fetch(url+path,{redirect:'manual'})));
  const [home,privacy,terms,refunds]=await Promise.all(replies.map(async(reply,index)=>{
    assert.equal(reply.status,200,paths[index]);
    assert.equal(reply.headers.get('location'),null);
    assert.equal(reply.headers.get('set-cookie'),null);
    assert.equal(reply.headers.get('x-robots-tag'),null);
    const html=await reply.text();
    assert.doesNotMatch(html,/name="robots" content="noindex"/);
    assert.ok(html.includes('<link rel="canonical" href="'+origin+paths[index]+'">'));
    assert.match(html,/<span>StreamHarbor <span class="brand-tv">TV<\/span><\/span>/);
    return html;
  }));
  assert.match(home,/<p class="feature-purpose" data-t="storePurpose">StreamHarbor TV lets you compare one-time IPTV passes/);
  assert.match(home,/<nav class="wrap home-dashboard" aria-labelledby="home-dashboard-title">/);
  assert.match(home,/id="home-plans-action" href="#plans"/);
  assert.match(home,/href="#setup" aria-labelledby="home-setup-title"/);
  assert.match(home,/id="home-account-action" href="\/account"/);
  assert.match(home,/href="\/contact" data-chat-open aria-labelledby="home-chat-title"/);
  assert.match(home,/<p data-t="setupCopy">[^<]*Google Sign-In is optional and used only to create or sign in to your account\.<\/p>/);
  assert.match(home,/<a href="\/privacy" data-t="privacy">Privacy policy<\/a>/);
  assert.match(privacy,/<h1 data-t="privacy">Privacy policy<\/h1>/);
  assert.match(privacy,/<h2>Google Sign-In: what we access and why<\/h2>/);
  assert.match(privacy,/Google account identifier, verified email address and display name/);
  assert.match(privacy,/We do not store Google access or refresh tokens/);
  assert.match(privacy,/<h2>Hosting, email and other services<\/h2>/);
  assert.match(privacy,/<h2>Retention, deletion and your choices<\/h2>/);
  assert.match(privacy,/<a class="button" href="\/contact" data-t="contactPage">Contact support<\/a>/);
  assert.match(privacy,/href="https:\/\/myaccount.google.com\/connections"/);
  assert.match(terms,/<h2>Accounts and access<\/h2>/);
  assert.match(refunds,/<h2>Request a review<\/h2>/);
});

test('only the owner can change storefront content and saved copy is safe in public HTML',async context=>{
  const origin='http://127.0.0.1:3000', ownerEmail='editor@example.test', password=randomUUID();
  const app=await createApp({env:{APP_URL:origin,OWNER_EMAIL:ownerEmail,OWNER_PASSWORD:password},path:':memory:',workers:false});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  context.after(()=>new Promise(resolve=>app.close(resolve)));
  const base='http://127.0.0.1:'+app.address().port;
  const post=(path,body,cookie='')=>fetch(base+path,{
    method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body),
  });
  const route='/api/admin/storefront';
  assert.match(await fetch(base).then(response=>response.text()),/arena-mobile-v2\.webp/);
  assert.equal((await post(route,{openingScene:'city'})).status,403);
  const auth=await post('/api/login',{email:ownerEmail,password});
  assert.equal(auth.status,200);
  const cookie=auth.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await post(route,{openingScene:'https://test.example/asset'},cookie)).status,400);
  assert.equal((await post(route,{heroLine1:'x'.repeat(35)},cookie)).status,400);
  assert.equal((await post(route,{privateCredential:'unused'},cookie)).status,400);
  const content={openingScene:'city',heroLine1:'A <b>new</b> view & more',heroLine2:'On your devices.',
    heroIntro:'Public intro only.',experienceTitle:'Find a new favorite.',experienceIntro:'Browse locally available categories.',
    deviceNote:'Confirm your device & region before ordering.',deviceAndroidNote:'Confirm the <model> & app store.',
    deviceAppleNote:'Check your iOS version.',deviceFireNote:'',deviceSmartNote:'',deviceDesktopNote:''};
  const saved=await post(route,content,cookie);
  assert.equal(saved.status,200);
  assert.deepEqual((await saved.json()).storefront,content);
  const home=await fetch(base).then(response=>response.text());
  assert.match(home,/data-scene="2"/);
  assert.match(home,/data-t="storePurpose">StreamHarbor TV lets you compare one-time IPTV passes/);
  assert.match(home,/href="\/media\/city-hero-v1\.webp" as="image"/);
  assert.match(home,/id="feature-art-mobile"[^>]+city-member-v1\.webp/);
  assert.match(home,/data-scene-button="2" aria-pressed="true"/);
  assert.match(home,/A &lt;b&gt;new&lt;\/b&gt; view &amp; more/);
  assert.doesNotMatch(home,/<b>new<\/b>/);
  assert.match(home,/Find a new favorite\./);
  for(const path of ['/devices','/help']) {
    const html=await fetch(base+path).then(response=>response.text());
    assert.match(html,/Confirm your device &amp; region before ordering/);
    assert.match(html,/Confirm the &lt;model&gt; &amp; app store/);
    assert.doesNotMatch(html,/<model>/);
    assert.match(html,/Check your iOS version/);
  }
  const guides=await fetch(base+'/help').then(response=>response.text());
  assert.match(guides,/id="android"[^>]*>[^]*?Confirm the &lt;model&gt; &amp; app store[^]*?<\/section>/);
  assert.deepEqual((await fetch(base+'/api/bootstrap').then(response=>response.json())).storefront,content);
  assert.equal((await post(route,{},cookie)).status,200);
  assert.match(await fetch(base).then(response=>response.text()),/id="headline"[^>]*><span[^>]+>Big nights\./);
  assert.doesNotMatch(await fetch(base+'/help').then(response=>response.text()),/Check your iOS version/);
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
    assert.equal((await post('/api/admin/storefront',{openingScene:'cinema',heroLine1:'Movie night.'},session.split(';')[0])).status,200);
    await stop();

    await start(env);
    const boot=await fetch(local+'/api/bootstrap').then(response=>response.json());
    assert.equal(boot.plans.find(plan=>plan.id==='monthly').amount,1799);
    assert.equal(boot.storefront.openingScene,'cinema');
    assert.equal(boot.storefront.heroLine1,'Movie night.');
    assert.equal((await post('/api/login',{email:env.OWNER_EMAIL,password})).status,200);
  } finally {
    await stop();
    await rm(directory,{recursive:true,force:true});
  }
});
