import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { get as httpGet } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';

const site='https://streamharbortv.com';
const legacyCard='/.well-known/mcp/server-card.json';
const fixtures=['/','/billing','/streaming-checklist','/plans','/devices','/faq','/how-it-works','/about','/contact','/regions','/uk',
  '/trial','/help','/terms','/privacy','/refunds'];
const userEmail='owner@example.test';

async function runningApp(t,env={}) {
  const password=randomUUID();
  const server=await createApp({env:{APP_URL:site,OWNER_EMAIL:userEmail,OWNER_PASSWORD:password,...env},path:':memory:',workers:false});
  t.after(()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const get=(route,headers={},options={})=>fetch(base+route,{headers,...options});
  const post=(route,body,cookie)=>fetch(base+route,{method:'POST',headers:{origin:site,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  async function signIn() {
    const response=await post('/api/login',{email:userEmail,password},'');
    assert.equal(response.status,200);
    await response.json();
    return response.headers.getSetCookie()[0].split(';')[0];
  }
  return {base,get,post,signIn};
}

const orgFrom=html=>JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph']
  .find(node=>node['@type']==='Organization');

test('sitemap dates all public URLs and a pass edit updates pricing without re-dating policies',async t=>{
  const {get,post,signIn}=await runningApp(t);
  async function sitemap() {
    const xml=await (await get('/sitemap.xml')).text();
    const rows=[...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)];
    assert.equal(rows.length,(xml.match(/<url>/g) || []).length);
    assert.deepEqual(rows.map(([,loc])=>loc),fixtures.map(route=>site+route));
    for (const [,,date] of rows) {
      assert.match(date,/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/);
      assert.ok(Number.isFinite(Date.parse(date)));
    }
    return Object.fromEntries(rows.map(([,loc,date])=>[new URL(loc).pathname,date]));
  }
  const before=await sitemap();
  assert.deepEqual(await sitemap(),before);
  const cookie=await signIn();
  for (const [route,body] of [
    ['/api/admin/plan',{id:'monthly',name:'Monthly [Plus]',months:1,amount:1999,connections:2,enabled:true}],
    ['/api/admin/settings',{whatsappNumber:'447352922395',whatsappEnabled:true,invoiceEnabled:false,autoAnswers:true,
      supportEmail:'help@example.test',trialEnabled:false,trialHours:48,regionCodes:'GB, IE'}],
  ]) {
    const res=await post(route,body,cookie);
    assert.equal(res.status,200);
    await res.json();
  }
  const after=await sitemap();
  assert.ok(after['/plans']>before['/plans']);
  assert.ok(after['/trial']>before['/trial']);
  for (const route of ['/refunds','/privacy','/terms']) assert.equal(after[route],before[route]);
  const description=await (await get('/',{accept:'text/markdown'})).text();
  assert.match(description,/Monthly \\\[Plus\\\]: 1 month, EUR 19\.99, 2 simultaneous streams/);
  assert.match(description,/New free trial requests are currently paused/);
  assert.match(description,/New invoice requests are currently paused/);
  const regions=await (await get('/regions',{accept:'text/markdown'})).text();
  assert.match(regions,/United Kingdom \(GB\), Ireland \(IE\)/);
  assert.doesNotMatch(regions,/Germany/);
});

test('only public edits advance content revisions; hidden reviews and unchanged writes do not',async t=>{
  const db=await openStore(':memory:');
  t.after(()=>db.close());
  const row=topic=>db.prepare('SELECT updated_at FROM public_content_revisions WHERE topic=?').get(topic);
  const reset=topic=>db.prepare("UPDATE public_content_revisions SET updated_at='1970-01-01T00:00:00.000Z' WHERE topic=?").run(topic);
  const old='1970-01-01T00:00:00.000Z';

  await reset('plans');
  await db.prepare("UPDATE plans SET amount=amount WHERE id='monthly'").run();
  await db.prepare("INSERT INTO plans(id,name,months,amount,connections,enabled) VALUES ('hidden','Hidden',2,1999,1,0)").run();
  assert.equal((await row('plans')).updated_at,old);
  await db.prepare("UPDATE plans SET enabled=0 WHERE id='monthly'").run();
  assert.ok((await row('plans')).updated_at>old);

  await db.prepare("INSERT INTO store_settings(key,value) VALUES ('autoAnswers','false'),('trialHours','72')").run();
  assert.equal(await row('autoAnswers'),undefined);
  await reset('trialHours');
  await db.prepare("UPDATE store_settings SET value='72' WHERE key='trialHours'").run();
  assert.equal((await row('trialHours')).updated_at,old);
  await db.prepare("UPDATE store_settings SET value='96' WHERE key='trialHours'").run();
  assert.ok((await row('trialHours')).updated_at>old);

  await db.prepare("INSERT INTO users(id,name,email) VALUES ('reviewer','Reviewer','reviewer@example.test')").run();
  await db.prepare("INSERT INTO customer_reviews(id,user_id,display_name,rating,body,state) VALUES ('one','reviewer','Reviewer',5,'Good','pending')").run();
  assert.equal(await row('reviews'),undefined);
  await db.prepare("UPDATE customer_reviews SET state='published' WHERE id='one'").run();
  assert.ok((await row('reviews')).updated_at>old);
  await reset('reviews');
  await db.prepare("UPDATE customer_reviews SET state='hidden' WHERE id='one'").run();
  assert.ok((await row('reviews')).updated_at>old);
});

test('normal browsers get HTML; explicit Markdown requests use the same public facts and never a session',async t=>{
  const {get,signIn}=await runningApp(t);
  const html=await get('/',{accept:'text/html,application/xhtml+xml,*/*;q=0.8'});
  const body=await html.text();
  assert.match(html.headers.get('content-type'),/^text\/html/);
  assert.equal(html.headers.get('vary'),'Accept');
  assert.match(body,/<link rel="icon" href="\/favicon.png" type="image\/png" sizes="120x120">/);
  assert.deepEqual(orgFrom(body).address,{'@type':'PostalAddress',addressCountry:'GB'});
  assert.equal(orgFrom(body).telephone,orgFrom(body).contactPoint.telephone);
  assert.ok(orgFrom(body).telephone.startsWith('+44'));
  assert.ok(!Object.hasOwn(orgFrom(body),'sameAs'));
  const png=await get('/favicon.png');
  const ico=await get('/favicon.ico');
  assert.equal(png.status,200);
  assert.equal(ico.status,200);
  assert.equal(ico.headers.get('content-type'),'image/vnd.microsoft.icon');
  const pngBytes=Buffer.from(await png.arrayBuffer()), icoBytes=Buffer.from(await ico.arrayBuffer());
  assert.equal(icoBytes.readUInt16LE(2),1);
  assert.deepEqual(icoBytes.subarray(icoBytes.readUInt32LE(18)),pngBytes);

  const plain=await get('/',{accept:'text/markdown'});
  assert.match(plain.headers.get('content-type'),/^text\/markdown;/);
  assert.equal(plain.headers.get('vary'),'Accept');
  const markdown=await plain.text();
  assert.match(markdown,/^# StreamHarbor TV/);
  assert.match(markdown,/Monthly: 1 month, EUR 12\.99/);
  assert.match(markdown,/Business address: United Kingdom/);
  assert.doesNotMatch(markdown,/<script|<html|Loading plans|owner@example\.test/);
  assert.ok(Buffer.byteLength(markdown)<Buffer.byteLength(body));
  const head=await get('/',{accept:'text/markdown'},{method:'HEAD'});
  assert.equal(head.headers.get('content-length'),String(Buffer.byteLength(markdown)));
  assert.equal(head.headers.get('content-type'),plain.headers.get('content-type'));
  assert.equal(head.headers.get('vary'),'Accept');
  assert.equal(await head.text(),'');

  for (const accept of ['*/*','text/*','text/html;q=.9, text/markdown;q=.5','text/markdown;q=0, */*']) {
    const res=await get('/',{accept});
    assert.match(res.headers.get('content-type'),/^text\/html/);
    await res.text();
  }
  const cookie=await signIn();
  const signed=await get('/',{accept:'text/markdown, */*;q=0.1',cookie});
  assert.equal(await signed.text(),markdown);
  for (const route of ['/account','/tv/admin','/checkout','/order-confirmation']) {
    const res=await get(route,{accept:'text/markdown',cookie});
    assert.match(res.headers.get('content-type'),/^text\/html/);
    const content=await res.text();
    assert.match(content,/name="robots" content="noindex"/);
    assert.doesNotMatch(content,/owner@example\.test/);
  }
});

test('only configured public address details and HTTPS identity URLs are published',async t=>{
  const profile='https://profiles.example.com/streamharbor?entry=1&region=gb';
  const {get}=await runningApp(t,{
    PUBLIC_BUSINESS_STREET_ADDRESS:'Unit 12 & <Harbor Road>',
    PUBLIC_BUSINESS_LOCALITY:'Example city',
    PUBLIC_BUSINESS_POSTAL_CODE:'AB1 2CD',
    PUBLIC_SAME_AS:[profile,profile,'http://profile.example.com/insecure','https://wa.me/123456789','https://user:pass@example.net/',
      site+'/about','javascript:alert(1)'].join(','),
  });
  const business=orgFrom(await (await get('/')).text());
  assert.deepEqual(business.address,{'@type':'PostalAddress',addressCountry:'GB',streetAddress:'Unit 12 & <Harbor Road>',
    addressLocality:'Example city',postalCode:'AB1 2CD'});
  assert.deepEqual(business.sameAs,[profile]);
  const contact=await (await get('/contact')).text();
  assert.match(contact,/Unit 12 &amp; &lt;Harbor Road&gt;, Example city, AB1 2CD, United Kingdom/);
  assert.match(contact,/entry=1&amp;region=gb/);
  assert.doesNotMatch(contact,/<Harbor Road>|user:pass/);
});

test('public routes ship meaningful HTML before JavaScript runs; absent routes still return 404',async t=>{
  const {get}=await runningApp(t);
  const expectations=new Map([
    ['/plans',[/Compare one-time IPTV passes/,/€12\.99/,/Passes do not renew automatically/]],
    ['/contact',[/Open Live Chat/,/Business country: United Kingdom/,/Read the refund policy/]],
    ['/about',[/The storefront/,/How it works/]],
    ['/regions',[/Listed countries: /,/United Kingdom \(GB\)/]],
    ['/streaming-checklist',[/Confirm the device/,/Confirm availability/]],
    ['/refunds',[/How refunds are issued/,/Consumer rights/]],
  ]);
  for (const [route,patterns] of expectations) {
    const res=await get(route);
    assert.equal(res.status,200);
    const html=await res.text();
    for (const pattern of patterns) assert.match(html,pattern);
    assert.doesNotMatch(html,/Loading your workspace|name="robots" content="noindex"/);
  }
  assert.equal((await get('/this-page-does-not-exist')).status,404);
});

test('UK content, crawlable breadcrumbs and canonical redirects use verified public facts',async t=>{
  const {base,get,post,signIn}=await runningApp(t);
  const homepage=await (await get('/')).text();
  assert.match(homepage,/<a href="\/uk"[^>]*>UK IPTV guide<\/a>/);
  const page=await (await get('/uk')).text();
  assert.match(page,/<title>IPTV in the UK: plans, trial and setup · StreamHarbor TV<\/title>/);
  assert.match(page,/<meta property="og:image" content="https:\/\/streamharbortv.com\/media\/arena-hero-v2.webp">/);
  assert.match(page,/<nav class="wrap site-breadcrumbs"[^>]+><ol><li><a href="\/">Home<\/a><\/li><li><a href="\/regions">Countries and lineup/);
  assert.match(page,/United Kingdom is in the current list of countries/);
  assert.match(page,/href="\/help#fire"/);
  const graph=JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(graph.find(item=>item['@type']==='BreadcrumbList').itemListElement.map(({item})=>item),
    [site+'/',site+'/regions',site+'/uk']);
  const trail=await get('/uk/?source=test',{},{redirect:'manual'});
  assert.equal(trail.status,308);
  assert.equal(trail.headers.get('location'),site+'/uk?source=test');
  const alias=await new Promise((resolve,reject)=>httpGet(base+'/uk',{headers:{Host:'www.streamharbortv.com'}},res=>{
    const result={status:res.statusCode,location:res.headers.location};
    res.resume().on('end',()=>resolve(result)).on('error',reject);
  }).on('error',reject));
  assert.deepEqual(alias,{status:308,location:site+'/uk'});
  assert.equal((await get('/tv/admin')).headers.get('x-robots-tag'),'noindex');
  const cookie=await signIn();
  const update=await post('/api/admin/settings',{whatsappNumber:'447352922395',whatsappEnabled:true,invoiceEnabled:false,
    autoAnswers:true,trialEnabled:false,regionCodes:'IE'},cookie);
  assert.equal(update.status,200);
  const md=await (await get('/uk',{accept:'text/markdown'})).text();
  assert.match(md,/UK availability is not confirmed/);
  assert.match(md,/New free trial requests are currently paused/);
  assert.match(md,/New invoice requests are currently paused/);
});

test('public server cards advertise an actual MCP endpoint and it only reads allowlisted public resources',async t=>{
  const {base,get}=await runningApp(t);
  const discovery=await get(legacyCard,{origin:'https://scanner.example.test'});
  assert.equal(discovery.status,200);
  assert.equal(discovery.headers.get('access-control-allow-origin'),'*');
  assert.match(discovery.headers.get('content-type'),/^application\/json/);
  const legacy=await discovery.json();
  assert.equal(legacy.transport.endpoint,site+'/mcp');
  assert.deepEqual(legacy.capabilities,{resources:{}});
  const latest=await get('/mcp/server-card');
  assert.equal(latest.headers.get('content-type'),'application/mcp-server-card+json');
  const card=await latest.json();
  assert.equal(card.name,legacy.serverInfo.name);
  assert.equal(card.remotes[0].url,legacy.transport.endpoint);
  assert.ok(!Object.hasOwn(card,'capabilities'));
  assert.deepEqual(await (await get('/.well-known/ai-catalog.json')).json().then(result=>result.entries[0].url),site+'/mcp/server-card');
  const head=await get(legacyCard,{},{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(head.headers.get('content-length'),String(Buffer.byteLength(JSON.stringify(legacy))));
  assert.equal(await head.text(),'');

  const blocked=await fetch(base+'/mcp',{method:'POST',headers:{origin:'https://other.example.test','content-type':'application/json'},body:'{}'});
  assert.equal(blocked.status,403);
  await blocked.text();
  const stream=await get('/mcp',{accept:'text/event-stream'});
  assert.equal(stream.status,405);
  assert.equal(stream.headers.get('allow'),'POST');
  await stream.text();

  const client=new Client({name:'streamharbor-test',version:'1.0.0'});
  t.after(()=>client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',base)));
  assert.equal(client.getServerVersion().version,legacy.serverInfo.version);
  assert.deepEqual(client.getServerCapabilities(),{resources:{}});
  const {resources}=await client.listResources();
  assert.deepEqual(resources.map(resource=>resource.uri),[...fixtures.map(route=>site+route),'mcp://server-card.json']);
  for (const route of fixtures) {
    const {contents:[resource]}=await client.readResource({uri:site+route});
    assert.equal(resource.mimeType,'text/markdown');
    assert.equal(resource.text,await (await get(route,{accept:'text/markdown'})).text());
  }
  const resource=await client.readResource({uri:'mcp://server-card.json'});
  assert.deepEqual(JSON.parse(resource.contents[0].text),card);
  await assert.rejects(client.readResource({uri:site+'/account'}),/not found/i);
});
