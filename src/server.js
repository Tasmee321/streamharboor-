import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { openStore, transaction, expirationFrom, tursoSettings } from './store.js';
import { secret, hash, passwordHash, passwordMatches, integrations, startMailWorker, regionalPrice, createMailBudget, mailCheckFailure } from './services.js';
import { createNotifications, notificationEvents } from './notifications.js';
import { createAdminData } from './admin-data.js';
import { agentRequestText, agentSupport, answerSupport, supportTopicAnswer, supportTopicQuestion } from './support.js';
import { createChat } from './chat.js';
import { createOwnerAlerts } from './alerts.js';
import { deploymentOrigin, deploymentDatabase, isProduction, loopback } from './deployment.js';
import { acceptsMarkdown, discoveryResponse, markdownType, renderPublicHtml, renderPublicMarkdown } from './discovery.js';
import { isPublicPage, publicPages } from './public-pages.js';
import { publicIdentity } from './public-identity.js';
import { createPublicMcp, mcpPath } from './public-mcp.js';
import { createEmailAuth } from './email-auth.js';
import { createReviews } from './reviews.js';
import { createCustomerOperations, isCustomerId, looksPrivate, trialDevices as supportedTrialDevices } from './customer-operations.js';
import { normalizeStorefront } from '../public/storefront-content.js';

const publicRoot = new URL('../public/', import.meta.url);
const databasePath = fileURLToPath(new URL('../data/yasir.sqlite', import.meta.url));
const sessionLife = 14 * 86400;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const trialDevices = new Set(supportedTrialDevices);
const phonePattern=/^[1-9][0-9]{7,14}$/;
const normalizePhone=value=>typeof value==='string'?value.trim().replace(/[+()\s-]/g,''):'';
const defaultRegionList='DE,IE,GB,US,CA,FR,PK,AE';
const regionLimit=40;
const countryCodes=new Set((
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '+
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '+
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '+
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ '+
  'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ '+
  'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' '));
function parseRegionCodes(value) {
  if(typeof value!=='string' || value.length>240) return null;
  if(!value.trim()) return [];
  const codes=[...new Set(value.trim().toUpperCase().split(/[\s,]+/).filter(Boolean))];
  return codes.length && codes.length<=regionLimit && codes.every(code=>countryCodes.has(code))?codes:null;
}
const publicCatalogPages=new Set(['/','/plans','/devices','/help','/trial','/faq','/billing','/contact','/how-it-works','/streaming-checklist','/regions','/uk']);
const staticFiles = new Map([
  ['/','index.html'], ['/account','portal.html'], ['/tv/admin','portal.html'], ['/checkout','portal.html'],
  ...[...publicPages.keys()].map(route=>[route,'portal.html']),
  ['/styles.css','styles.css'], ['/cinema.css','cinema.css'], ['/app.js','app.js'], ['/portal.js','portal.js'], ['/i18n.js','i18n.js'],
  ['/site-pages.js','site-pages.js'], ['/auth.js','auth.js'], ['/whatsapp.js','whatsapp.js'], ['/store-menu.js','store-menu.js'],
  ['/storefront-content.js','storefront-content.js'], ['/payment-receipt.js','payment-receipt.js'],
  ['/admin-customers.js','admin-customers.js'],
  ['/cart','portal.html'], ['/order-confirmation','portal.html'], ['/google.svg','google.svg'], ['/favicon.png','favicon.png'], ['/favicon.ico','favicon.ico'],
  ['/media/hero.webp','media/hero.webp'], ['/media/sports.webp','media/sports.webp'],
  ['/media/films.webp','media/films.webp'], ['/media/world.webp','media/world.webp'], ['/mark.svg','mark.svg'],
  ['/media/display.woff2','media/display.woff2'], ['/media/body.woff2','media/body.woff2'],
  ...['arena','city','cinema','tv','culture','desert'].map(name => ['/media/'+name+'.webp','media/'+name+'.webp']),
]);
const uiAssets=new Set([...staticFiles.keys()].filter(route=>/^\/[^/]+\.(?:css|js|svg)$/.test(route)));
const builtAssets=new Map();
const assetHash=createHash('sha256');
for (const route of uiAssets) {
  assetHash.update(route+'\0');
  const file=staticFiles.get(route), bytes=readFileSync(new URL(file,publicRoot));
  builtAssets.set(file,bytes);
  assetHash.update(bytes);
}
const uiPrefix='/assets/'+assetHash.digest('hex').slice(0,12);
for (const route of uiAssets) staticFiles.set(uiPrefix+route,staticFiles.get(route));
function versionAssets(html) {
  return html.replace(/\b(href|src)="(\/[^/"?#]+\.(?:css|js|svg))"/g,
    (whole,attribute,route)=>uiAssets.has(route)?attribute+'="'+uiPrefix+route+'"':whole);
}
for (const name of ['arena-hero','arena-mobile','city-member','city-hero','desert-mobile',...['sports','cinema','city','tv','desert','culture'].map(asset=>asset+'-card')]) {
  const file='media/'+name+'-v1.webp';
  staticFiles.set('/'+file,file);
}
for(const name of ['arena-hero','arena-mobile']) {
  const file='media/'+name+'-v2.webp';
  staticFiles.set('/'+file,file);
}
const mime = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  webp: 'image/webp', svg: 'image/svg+xml', png: 'image/png', ico: 'image/vnd.microsoft.icon', woff2: 'font/woff2' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function requireOk(condition, status, message) { if (!condition) throw new HttpError(status, message); }
function field(value, max) { return typeof value === 'string' ? value.trim().slice(0, max + 1) : ''; }
function emailOf(value) { return field(value, 254).toLowerCase(); }
function cookieOf(req, name) {
  return (req.headers.cookie || '').split(';').map(pair => pair.trim()).find(pair => pair.startsWith(name + '='))?.slice(name.length + 1) || '';
}
function cookie(res, name, value, life, secure) {
  res.appendHeader('Set-Cookie', name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + life + (secure ? '; Secure' : ''));
}
function json(res, value, status=200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
function redirect(res, to) { res.writeHead(303, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
async function requestBody(req, raw = false) {
  const max = raw ? 128_000 : 16_000;
  requireOk(!req.headers['content-length'] || Number(req.headers['content-length']) <= max, 413, 'Request too large.');
  const chunks = [];
  let received = 0;
  for await (const chunk of req) {
    received += chunk.length;
    requireOk(received <= max, 413, 'Request too large.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (raw) return bytes;
  requireOk(req.headers['content-type']?.includes('application/json'), 415, 'Send JSON.');
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Handler returns a single invalid-body response. */ }
  throw new HttpError(400, 'Invalid JSON request.');
}

export async function createApp({ env = process.env, path, workers = true, stripeClient, googleFetch = fetch, mailClient } = {}) {
  const base = deploymentOrigin(env);
  const businessIdentity = publicIdentity(env,base);
  const local = !isProduction(env) && loopback(base.hostname);
  const secure = base.protocol === 'https:';
  const defaultRegions=[...new Set((env.REGIONS || defaultRegionList).split(',').map(value=>value.trim().toUpperCase()).filter(value=>/^[A-Z]{2}$/.test(value)))].slice(0,regionLimit);
  const channelCount=Number(env.VERIFIED_CHANNEL_COUNT || 0);
  if (!defaultRegions.length || !Number.isSafeInteger(channelCount) || channelCount<0 || channelCount>1000000) throw new Error('Invalid regional configuration.');
  const { stripe: configuredStripe, smtp: configuredMail, google } = integrations(env, base);
  const smtp=mailClient ?? configuredMail;
  const stripe = stripeClient ?? configuredStripe;
  const dailyLimit=Number(env.SMTP_DAILY_LIMIT || 90);
  if(!Number.isInteger(dailyLimit) || dailyLimit<1 || dailyLimit>300) throw new Error('SMTP_DAILY_LIMIT must be an integer from 1 to 300.');
  const defaultNumber=normalizePhone(env.WHATSAPP_NUMBER ?? '447352922395');
  if(defaultNumber && !phonePattern.test(defaultNumber)) throw new Error('WHATSAPP_NUMBER must be an international number.');
  const cloud = path===undefined ? tursoSettings(env) : null;
  const db = await openStore(cloud ? undefined : path ?? deploymentDatabase(env,databasePath,base),cloud);
  const budget=createMailBudget(db,dailyLimit);
  const reviews=createReviews(db);
  const chat=createChat(db);
  const alerts=createOwnerAlerts(db,base,env);
  const notifications=createNotifications(db,base,requireOk);
  const customerOps=createCustomerOperations({db,base,requireOk,storeSettings,key:env.ACCESS_DETAILS_KEY});
  const adminData=createAdminData({db,chat,storeSettings,budget,smtp,notifications,notificationEvents,
    secureDelivery:customerOps.secureDelivery,trialDevices:supportedTrialDevices,requireOk});
  const confirmationUrl=(reference)=>new URL('/order-confirmation?order='+encodeURIComponent(reference),base).href;
  async function welcome(id,name,email) {
    const {reference}=await db.prepare('SELECT reference FROM customer_references WHERE user_id=?').get(id);
    await notifications.automatic('welcome:'+id,email,'StreamHarbor TV: Welcome aboard',
      'Hi '+name+',\nYour StreamHarbor TV account is ready. Browse passes, check compatible devices and manage orders from your account.\n'
      +'Customer ID: '+reference+'\n'+new URL('/account',base).href);
  }
  const emailAuth=createEmailAuth({db,smtp,budget,from:env.MAIL_FROM,base,requireOk,welcome});
  async function storeSettings() {
    const stored=Object.fromEntries((await db.prepare('SELECT key,value FROM store_settings').all()).map(row=>[row.key,row.value]));
    const overrideRegions=parseRegionCodes(stored.regionCodes) || [];
    let storefront;
    try { storefront=normalizeStorefront(JSON.parse(stored.storefront || '{}')); } catch { /* Keep public defaults if saved text is invalid. */ }
    return {
      whatsappNumber:stored.whatsappNumber ?? defaultNumber,
      whatsappEnabled:stored.whatsappEnabled!=='false',
      invoiceEnabled:stored.invoiceEnabled!=='false',
      autoAnswers:stored.autoAnswers!=='false',
      supportEmail:stored.supportEmail || '',
      trialEnabled:stored.trialEnabled!=='false',
      trialHours:Number(stored.trialHours) || 72,
      defaultRegions,regionCodes:overrideRegions.join(', '),regions:overrideRegions.length?overrideRegions:defaultRegions,
      storefront:storefront || normalizeStorefront({}),
    };
  }
  let catalog;
  async function publicCatalog(includeReviews=false) {
    if (!catalog || catalog.expires<=Date.now()) {
      const entry={expires:Date.now()+60000};
      entry.data=Promise.all([
        db.prepare('SELECT id,name,months,amount,connections,enabled FROM plans WHERE enabled=1 ORDER BY months').all(),
        storeSettings(),
      ]).then(([plans,settings])=>({plans,settings})).catch(error=>{
        if (catalog===entry) catalog=undefined;
        console.error('Public catalog:',error.code || error.name);
        return undefined;
      });
      catalog=entry;
    }
    const entry=catalog;
    if(!includeReviews) return entry.data;
    entry.reviews ??= reviews.published().catch(error=>{
      entry.reviews=undefined;
      console.error('Public reviews:',error.code || error.name);
      return [];
    });
    const [data,list]=await Promise.all([entry.data,entry.reviews]);
    return data?{...data,reviews:list}:undefined;
  }
  async function readPublicMarkdown(route) {
    const data=publicCatalogPages.has(route)?await publicCatalog():{};
    return data?renderPublicMarkdown(route,base,businessIdentity,data):undefined;
  }
  const publicMcp=createPublicMcp(base,readPublicMarkdown);
  async function publicRevisions() {
    try {
      const rows=await db.prepare('SELECT topic,updated_at FROM public_content_revisions').all();
      return new Map(rows.map(({topic,updated_at})=>[topic,updated_at]));
    } catch(error) {
      console.error('Public revisions:',error.code || error.name);
      return new Map();
    }
  }
  try {
    if (env.OWNER_EMAIL || env.OWNER_PASSWORD) {
      const email = emailOf(env.OWNER_EMAIL);
      const pass = env.OWNER_PASSWORD || '';
      if (!emailPattern.test(email) || email.length>254) throw new Error('Owner setup needs a valid email.');
      const exists = (await db.prepare('SELECT role FROM users WHERE email=?').get(email));
      if (exists && exists.role !== 'owner') throw new Error('The owner email is already in use by another account.');
      if (!exists) {
        if (pass.length < 12 || pass.length > 128) throw new Error('New owner setup needs a 12–128 character password.');
        await db.prepare("INSERT INTO users(id,name,email,password,role) VALUES (?,?,?,?,'owner')")
          .run(randomUUID(), 'Store owner', email, await passwordHash(pass));
      }
    }
    if (!local && !(await db.prepare("SELECT id FROM users WHERE role='owner' LIMIT 1").get())) throw new Error('Provision an owner account before public use.');
  } catch (error) {
    await db.close();
    throw error;
  }
  const stopMailWorker = workers && smtp ? startMailWorker(db,smtp,env.MAIL_FROM,base,budget,noticesAt=>notifications.schedule(noticesAt)) : null;
  const buckets = new Map();
  function limit(req, key, cap) {
    const now = Date.now();
    if (buckets.size > 2000) for (const [id, bucket] of buckets) if (bucket.end < now) buckets.delete(id);
    const id = key + ':' + req.socket.remoteAddress;
    const prior = buckets.get(id) || { count:0, end:0 };
    const bucket = prior.end < now ? { count:1, end:now + 60000 } : { ...prior, count:prior.count+1 };
    buckets.set(id,bucket);
    requireOk(bucket.count <= cap, 429, 'Too many requests. Try again in a minute.');
  }
  async function actor(req) {
    const token = cookieOf(req, 'yasir_session');
    return token ? (await db.prepare(`SELECT u.id,u.name,u.email,u.role,c.reference FROM sessions s JOIN users u ON u.id=s.user_id
      JOIN customer_references c ON c.user_id=u.id WHERE s.token=? AND s.expires>?
      AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=u.id)`).get(hash(token), Date.now())) : null;
  }
  async function login(res, id) {
    const token = secret();
    await db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    const session=await db.prepare(`INSERT INTO sessions(token,user_id,expires) SELECT ?,?,?
      WHERE NOT EXISTS(SELECT 1 FROM archived_customers WHERE user_id=?)`).run(hash(token),id,Date.now()+sessionLife*1000,id);
    requireOk(session.changes,401,'This account is no longer available.');
    cookie(res,'yasir_session',token,sessionLife,secure);
  }
  const orderDetails=`SELECT o.*,r.reference,CASE WHEN o.mode='support-invoice' THEN o.payment_ref END AS invoice_reference
    FROM orders o JOIN order_references r ON r.order_id=o.id WHERE o.mode IN ('stripe','support-invoice')`;
  const orderOf=(id)=>db.prepare(orderDetails+' AND o.id=?').get(id);
  const userOf = async (id) => (await db.prepare('SELECT * FROM users WHERE id=?').get(id));
  const audit = async (user, action, subject) => (await db.prepare('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)').run(user.email,action,subject));
  function requireUser(user) { requireOk(user,401,'Sign in to continue.'); }
  function requireStaff(user) { requireOk(user && user.role !== 'customer',403,'Staff access required.'); }
  function requireOwner(user) { requireOk(user?.role === 'owner',403,'Owner access required.'); }
  async function requirePresent(id) {
    requireOk(!await db.prepare('SELECT 1 FROM archived_customers WHERE user_id=?').get(id),404,'Customer account not found.');
  }
  async function oauthDestination(value, plan) {
    if(value==='admin') return '/tv/admin';
    if(value==='checkout' || value==='trial') {
      const available=plan && (await db.prepare('SELECT id FROM plans WHERE id=? AND enabled=1').get(plan));
      return '/'+value+(available?'?plan='+encodeURIComponent(available.id):'');
    }
    return '/account';
  }
  function chatIdentity(req,user) {
    const token=field(cookieOf(req,'yasir_chat'),100);
    return user ? { column:'user_id', key:user.id, subject:'user:'+user.id } :
      token && { column:'guest_id', key:hash(token), subject:'guest:'+hash(token) };
  }
  async function unread(identity) {
    if(!identity) return 0;
    return (await db.prepare(`SELECT count(*) AS total FROM messages WHERE ${identity.column}=? AND sender='staff'
      AND name='StreamHarbor Support' AND id>coalesce((SELECT seen FROM chat_reads WHERE subject=?),0)`).get(identity.key,identity.subject)).total;
  }
  async function trialOf(user) {
    const trial=await db.prepare(`SELECT t.status,t.device,t.country,t.note,t.expires_at,t.created_at,p.plan_name,
      EXISTS(SELECT 1 FROM private_access_details d WHERE d.scope='trial' AND d.entity_id=t.user_id AND d.user_id=t.user_id) AS has_private_details
      FROM trials t LEFT JOIN trial_plans p ON p.user_id=t.user_id WHERE t.user_id=?`).get(user.id);
    if(!trial) return null;
    if(trial.status==='active' && (!trial.expires_at || trial.expires_at<=new Date().toISOString())) {
      trial.status='expired';trial.note=null;
    }
    trial.has_private_details=trial.status==='active' && Boolean(trial.has_private_details);
    return trial;
  }
  const couponCode = (value) => field(value,32).toUpperCase();
  const validCode = (value) => /^[A-Z0-9][A-Z0-9-]{2,31}$/.test(value);
  async function quote(body) {
    const plan = typeof body.planId==='string' && (await db.prepare('SELECT * FROM plans WHERE id=? AND enabled=1').get(body.planId));
    requireOk(plan,404,'This plan is unavailable.');
    const code = couponCode(body.coupon);
    let discount = 0;
    if (code) {
      const coupon = validCode(code) && (await db.prepare('SELECT * FROM coupons WHERE code=? AND enabled=1').get(code));
      requireOk(coupon && (!coupon.expires_at || coupon.expires_at > new Date().toISOString()),400,'This coupon is unavailable or has expired.');
      discount = Math.floor(plan.amount*coupon.percent/100);
      requireOk(discount > 0 && plan.amount-discount >= 50,400,'This coupon is not valid for the selected pass.');
    }
    return { plan, code, subtotal:plan.amount, discount, total:plan.amount-discount };
  }
  async function markPaid(order, reference) {
    await transaction(db, async () => {
      const state = (await db.prepare("UPDATE orders SET status='paid',payment_ref=?,paid_at=? WHERE id=? AND status='pending'")
        .run(reference,new Date().toISOString(),order.id));
      if (!state.changes) return;
      await notifications.automatic('receipt:'+order.id,(await userOf(order.user_id)).email,'StreamHarbor TV: Order confirmed',
        'Order reference: '+order.reference+'\nPass: '+order.plan_name+' ('+order.months+' month(s))\nAmount paid: EUR '+(order.amount/100).toFixed(2)
        +'\nYour order is confirmed. Setup will appear after activation.\n'+confirmationUrl(order.reference));
    });
  }
  async function markFailed(order) {
    await transaction(db, async () => {
      if (!(await db.prepare("UPDATE orders SET status='failed' WHERE id=? AND status='pending'").run(order.id)).changes) return;
      await notifications.automatic('failed:'+order.id,(await userOf(order.user_id)).email,'StreamHarbor TV: Payment not completed',
        'Order reference: '+order.reference+'\nPayment was not completed. Choose a pass and prepare an invoice at '+new URL('/#plans',base).href);
    });
  }
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
    try {
      const url = new URL(req.url,base);
      const route = url.pathname;
      const get = req.method === 'GET';
      const post = req.method === 'POST';
      const read = get || req.method === 'HEAD';
      const noSlash=route.endsWith('/') && route!=='/'?route.slice(0,-1):route;
      const publicSlash=noSlash!==route && isPublicPage(noSlash);
      const alias=!base.hostname.startsWith('www.') && req.headers.host?.toLowerCase()==='www.'+base.host;
      if(read && (publicSlash || alias)) {
        res.writeHead(308,{Location:base.origin+(publicSlash?noSlash:route)+url.search,'Cache-Control':'no-cache'});
        res.end();
        return;
      }
      if (read && route === '/admin') {
        res.writeHead(308,{Location:'/tv/admin'+url.search,'Cache-Control':'no-cache'});
        res.end();
        return;
      }
      const mcpDocument=publicMcp.document(route);
      if (mcpDocument && (read || req.method==='OPTIONS')) {
        res.setHeader('Access-Control-Allow-Origin','*');
        res.setHeader('Access-Control-Allow-Methods','GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers','Accept, Content-Type');
        if (!read) {
          res.writeHead(204);
          res.end();
          return;
        }
        res.writeHead(200,{'Content-Type':mcpDocument.type,'Content-Length':Buffer.byteLength(mcpDocument.body),
          'Cache-Control':'public,max-age=3600'});
        res.end(get?mcpDocument.body:undefined);
        return;
      }
      if (route===mcpPath) {
        requireOk(req.headers.origin===undefined || req.headers.origin===base.origin,403,'Invalid request origin.');
        if (!post) {
          res.setHeader('Allow','POST');
          throw new HttpError(405,'This MCP endpoint accepts POST requests.');
        }
        limit(req,'public-mcp',120);
        res.setHeader('Cache-Control','no-store');
        await publicMcp.handle(req,res,await requestBody(req));
        return;
      }
      const discovery = read && discoveryResponse(route,base,route==='/sitemap.xml'?await publicRevisions():undefined,businessIdentity.lastmod);
      if (discovery) {
        res.writeHead(200, { 'Content-Type': discovery.type, 'Content-Length': Buffer.byteLength(discovery.body),
          'Cache-Control': route==='/sitemap.xml'?'public,max-age=300':'public,max-age=3600' });
        res.end(get ? discovery.body : undefined);
        return;
      }
      if (read && isPublicPage(route)) {
        res.setHeader('Vary','Accept');
        if (route === '/') res.setHeader('Link','<'+new URL('/llms.txt',base).href+'>; rel="alternate"; type="text/plain"');
        if (acceptsMarkdown(req.headers.accept)) {
          const markdown=await readPublicMarkdown(route);
          requireOk(markdown!==undefined,503,'Public store information is temporarily unavailable.');
          res.writeHead(200,{'Content-Type':markdownType,'Content-Length':Buffer.byteLength(markdown),'Cache-Control':'no-cache'});
          res.end(get?markdown:undefined);
          return;
        }
      }
      if (read && staticFiles.has(route)) {
        const file = staticFiles.get(route);
        try {
          const [fileBytes,catalogData]=await Promise.all([
            !local && builtAssets.has(file)?builtAssets.get(file):readFile(new URL(file,publicRoot)),
            publicCatalogPages.has(route)?publicCatalog(route==='/'):undefined,
          ]);
          const html=isPublicPage(route)
            ? renderPublicHtml(fileBytes.toString('utf8'),route,base,businessIdentity,catalogData)
            : file.endsWith('.html')?fileBytes.toString('utf8'):null;
          const bytes=html===null?fileBytes:Buffer.from(local?html:versionAssets(html));
          const type = file.split('.').at(-1);
          if(type==='html' && !isPublicPage(route)) res.setHeader('X-Robots-Tag','noindex');
          const cache = route.startsWith(uiPrefix+'/') || /-v[12]\.webp$/.test(file) ? 'public,max-age=31536000,immutable'
            : ['webp','woff2','png','ico'].includes(type) ? 'public,max-age=86400' : 'no-cache';
          res.writeHead(200, { 'Content-Type': mime[type], 'Content-Length': bytes.length,
            'Cache-Control': cache });
          res.end(req.method === 'HEAD' ? undefined : bytes);
          return;
        } catch (error) {
          if (error.code === 'ENOENT') throw new HttpError(404,'File not found.');
          throw error;
        }
      }
      if (route === '/api/stripe/webhook' && post) {
        requireOk(stripe,404,'Webhook not configured.');
        let event;
        try { event = stripe.webhooks.constructEvent(await requestBody(req,true),req.headers['stripe-signature'],env.STRIPE_WEBHOOK_SECRET); }
        catch { throw new HttpError(400,'Invalid webhook.'); }
        const checkout = event.data.object;
        const order = checkout.metadata?.orderId ? (await orderOf(checkout.metadata.orderId)) : null;
        if (order?.mode === 'stripe' && checkout.id === order.payment_ref) {
          if (['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)
            && checkout.payment_status === 'paid' && checkout.amount_total === order.amount && checkout.currency === 'eur') {
            await markPaid(order,checkout.payment_intent);
          } else if (['checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type)) await markFailed(order);
        }
        return json(res,{ received:true });
      }
      if (post) requireOk(req.headers.origin === base.origin,403,'Invalid request origin.');
      if (get && route === '/api/health') return json(res,{ up:true });
      const user = route.startsWith('/api/') ? (await actor(req)) : null;
      if (get && route === '/api/bootstrap') {
        const data=await publicCatalog();
        requireOk(data,503,'Store details are temporarily unavailable.');
        const {settings,plans}=data;
        const whatsapp=settings.whatsappEnabled?settings.whatsappNumber:'';
        return json(res,{ user, google:Boolean(google), emailCode:Boolean(smtp), payments:false,
          whatsapp,invoiceAssistance:settings.invoiceEnabled,supportEmail:settings.supportEmail,trialEnabled:settings.trialEnabled,trialHours:settings.trialHours,
          storefront:settings.storefront,autoAnswers:settings.autoAnswers,guestChat:Boolean(cookieOf(req,'yasir_chat')),regions:settings.regions, channelCount, plans,
          ...(user && user.role!=='customer'?{privateAccessConfigured:customerOps.secureDelivery}:{}) });
      }
      if (get && route === '/api/region/price') {
        const country=url.searchParams.get('country');
        const data=await publicCatalog();
        requireOk(data,503,'Store details are temporarily unavailable.');
        requireOk(data.settings.regions.includes(country),404,'This country is not listed.');
        return json(res,await regionalPrice(country));
      }
      if (post && route === '/api/register') {
        throw new HttpError(400,'Verify your email to create an account.');
      }
      if (post && route === '/api/login') {
        limit(req,'auth',12);
        const body = await requestBody(req);
        const email = emailOf(body.email);
        const pass = body.password;
        requireOk(email.length<=254 && emailPattern.test(email) && typeof pass==='string' && pass.length<=128 && pass.length>0,400,'Enter a valid email and password.');
        const account = (await db.prepare('SELECT * FROM users WHERE email=?').get(email));
        requireOk(await passwordMatches(pass,account?.password),401,'Email or password is incorrect.');
        await login(res,account.id);
        return json(res,{ ok:true });
      }
      if (post && route === '/api/logout') {
        await db.prepare('DELETE FROM sessions WHERE token=?').run(hash(cookieOf(req,'yasir_session')));
        cookie(res,'yasir_session','',0,secure);
        return json(res,{ ok:true });
      }
      const codeRoute=post && route.match(/^\/api\/auth\/(email-code|signup|password-reset)\/(send|verify)$/);
      if (codeRoute) {
        requireOk(smtp,503,'Email verification is temporarily unavailable.');
        const [,flow,step]=codeRoute;
        const purpose=flow==='signup'?'signup':flow==='password-reset'?'reset':'signin';
        limit(req,'email-code-'+step,step==='send'?8:24);
        const body=await requestBody(req);
        if (step==='send') {
          const email=emailOf(body.email);
          requireOk(email.length<=254 && emailPattern.test(email),400,'Enter a valid email address.');
          return json(res,await emailAuth.send(purpose,email,body.password,body.challenge),202);
        }
        if (purpose!=='signin') {
          requireOk(typeof body.password==='string' && body.password.length>=12 && body.password.length<=128,
            400,'Use a password with 12–128 characters.');
        }
        const name=field(body.name,80);
        if (purpose==='signup') requireOk(name.length>0 && name.length<=80,400,'Enter a display name.');
        const accountId=await emailAuth.verify(purpose,{challenge:body.challenge,code:body.code,name:purpose==='signup'?name:undefined,password:body.password});
        if (purpose==='reset') {
          cookie(res,'yasir_session','',0,secure);
          return json(res,{ok:true});
        }
        await login(res,accountId);
        return json(res,{ok:true});
      }
      if (get && route === '/api/oauth/google') {
        requireOk(google,503,'Google sign-in is not configured.');
        limit(req,'oauth',12);
        const state=secret(), verifier=secret();
        await db.prepare('DELETE FROM oauth_attempts WHERE expires<?').run(Date.now());
        await db.prepare('INSERT INTO oauth_attempts VALUES (?,?,?)').run(hash(state),verifier,Date.now()+600000);
        const plan=field(url.searchParams.get('plan'),32);
        const purpose=url.searchParams.get('flow') || (plan?'checkout':'account');
        const next=(await oauthDestination(purpose,plan));
        cookie(res,'yasir_oauth',state+'.'+encodeURIComponent(next),600,secure);
        const consent = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        consent.search = new URLSearchParams({ client_id:google.id,redirect_uri:google.redirect,scope:'openid email profile',
          response_type:'code',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method:'S256',prompt:'select_account' }).toString();
        const locale=url.searchParams.get('hl');
        if(['en','de','fr'].includes(locale)) consent.searchParams.set('hl',locale);
        return redirect(res,consent.href);
      }
      if (get && route === '/api/oauth/google/callback') {
        let destination='/account';
        try {
          requireOk(google,503,'Google sign-in is not configured.');
          const state=field(url.searchParams.get('state'),43),code=field(url.searchParams.get('code'),2048);
          const [expectedState, next]=cookieOf(req,'yasir_oauth').split('.');
          requireOk(state.length===43 && state===expectedState,400,'Google sign-in expired.');
          const attempt = (await db.prepare('DELETE FROM oauth_attempts WHERE state=? AND expires>? RETURNING verifier').get(hash(state),Date.now()));
          cookie(res,'yasir_oauth','',0,secure);
          requireOk(attempt,400,'Google sign-in expired.');
          if(next) {
            const proposed=new URL(decodeURIComponent(next),base);
            if(proposed.origin===base.origin) destination=(await oauthDestination(proposed.pathname.slice(1),proposed.searchParams.get('plan')));
          }
          if(url.searchParams.get('error')==='access_denied') return redirect(res,destination+(destination.includes('?')?'&':'?')+'oauth=cancelled');
          requireOk(code && code.length<=2048,400,'Google sign-in did not complete.');
          const tokenReply = await googleFetch('https://oauth2.googleapis.com/token',{ method:'POST',signal:AbortSignal.timeout(8000),
            body:new URLSearchParams({ code, client_id:google.id,client_secret:google.secret,redirect_uri:google.redirect,
              code_verifier:attempt.verifier,grant_type:'authorization_code' }) });
          requireOk(tokenReply.ok,400,'Google sign-in could not be verified.');
          const tokens = await tokenReply.json();
          requireOk(typeof tokens.access_token==='string' && tokens.access_token.length>0 && tokens.access_token.length<=8192,400,'Google sign-in could not be verified.');
          const profileReply = await googleFetch('https://openidconnect.googleapis.com/v1/userinfo',{ signal:AbortSignal.timeout(8000),
            headers:{ Authorization:'Bearer '+tokens.access_token } });
          requireOk(profileReply.ok,400,'Google sign-in could not be verified.');
          const profile = await profileReply.json();
          const email = emailOf(profile.email);
          requireOk(profile.email_verified === true && email.length<=254 && emailPattern.test(email) &&
            typeof profile.sub==='string' && profile.sub.length>0 && profile.sub.length<=255,400,'A verified Google email is required.');
          let account=(await db.prepare('SELECT id FROM users WHERE google_id=?').get(profile.sub));
          if (!account) {
            const id=randomUUID(), name=field(profile.name,80).slice(0,80) || email.split('@')[0].slice(0,80);
            await transaction(db,async()=>{
              const created=await db.prepare('INSERT OR IGNORE INTO users(id,name,email,google_id) VALUES (?,?,?,?)').run(id,name,email,profile.sub);
              requireOk(created.changes,409,'This email already uses password sign-in.');
              await welcome(id,name,email);
            });
            account={ id };
          }
          await login(res,account.id);
          return redirect(res,destination);
        } catch (error) {
          if (!(error instanceof HttpError)) console.error('Google callback:',error.name);
          return redirect(res,destination+(destination.includes('?')?'&':'?')+'oauth='+(error.status===409?'password-account':'failed'));
        }
      }
      if (route==='/api/account/review' && (get || post)) {
        requireUser(user);
        requireOk(user.role==='customer',403,'Only customer accounts can submit reviews.');
        if (get) {
          const [review,eligible]=await Promise.all([reviews.own(user.id),reviews.eligible(user.id)]);
          return json(res,{review:review || null,eligible});
        }
        limit(req,'customer-review',10);
        const body=await requestBody(req);
        if (body.action==='withdraw') await reviews.withdraw(user.id);
        else {
          const name=field(body.name,40), message=field(body.body,500), rating=body.rating;
          requireOk(name.length>=2 && name.length<=40 && !/[@<>\r\n]/.test(name) &&
            message.length>=20 && message.length<=500 && Number.isInteger(rating) && rating>=1 && rating<=5 && body.consent===true,
            400,'Enter a public name, a rating, a review of 20–500 characters and consent to publish it.');
          await transaction(db,async()=>{
            requireOk(await reviews.eligible(user.id),403,'Review access opens after payment or trial activation.');
            await reviews.put(user.id,name,rating,message);
          });
        }
        catalog=undefined;
        return json(res,{review:await reviews.own(user.id)});
      }
      if (get && route==='/api/account/access') {
        requireUser(user);
        limit(req,'private-access',30);
        const scope=url.searchParams.get('scope');
        const entity=scope==='trial'?user.id:url.searchParams.get('order');
        requireOk(['trial','order'].includes(scope) && isCustomerId(entity),400,'Choose a valid access record.');
        return json(res,await customerOps.reveal(user.id,scope,entity));
      }
      if (get && route === '/api/account') {
        requireUser(user);
        const now=new Date().toISOString();
        return json(res,{ user, trial:(await trialOf(user)), orders:(await db.prepare(`SELECT o.id,r.reference,
          o.plan_id,o.plan_name,o.months,o.amount,o.connections,o.created_at,o.paid_at,o.expires_at,
          CASE WHEN o.status='active' AND (o.expires_at IS NULL OR o.expires_at<=?) THEN 'expired' ELSE o.status END AS status,
          CASE WHEN o.status='active' AND o.expires_at>? THEN o.access_url END AS access_url,
          CASE WHEN o.status='active' AND o.expires_at>? THEN o.setup_note END AS setup_note,
          (o.status='active' AND o.expires_at>? AND EXISTS(SELECT 1 FROM private_access_details d
            WHERE d.scope='order' AND d.entity_id=o.id AND d.user_id=o.user_id)) AS has_private_details,
          coalesce(d.code,i.coupon) AS coupon,i.id AS invoice_reference,regions.country
          FROM orders o JOIN order_references r ON r.order_id=o.id
          LEFT JOIN invoice_requests i ON o.mode='support-invoice' AND i.id=o.payment_ref AND i.user_id=o.user_id
          LEFT JOIN order_discounts d ON d.order_id=o.id LEFT JOIN order_regions regions ON regions.order_id=o.id
          WHERE o.user_id=? AND o.mode IN ('stripe','support-invoice') ORDER BY o.rowid DESC LIMIT 100`).all(now,now,now,now,user.id)),
          invoices:await db.prepare(`SELECT i.id,i.plan_name,i.months,i.amount,i.status,i.created_at,r.reference AS order_reference
            FROM invoice_requests i LEFT JOIN orders o ON o.mode='support-invoice' AND o.payment_ref=i.id AND o.user_id=i.user_id
            LEFT JOIN order_references r ON r.order_id=o.id WHERE i.user_id=? ORDER BY i.rowid DESC LIMIT 25`).all(user.id) });
      }
      if (get && route === '/api/order/confirmation') {
        requireUser(user);
        const key=field(url.searchParams.get('order'),36);
        requireOk(key && key.length<=36,404,'This order was not found.');
        const order=await db.prepare(orderDetails+` AND o.user_id=? AND o.id IN
          (?,(SELECT order_id FROM order_references WHERE reference=?))`).get(user.id,key,key.toUpperCase());
        requireOk(order,404,'This order was not found.');
        const status=order.status==='active' && (!order.expires_at || order.expires_at<=new Date().toISOString())?'expired':order.status;
        return json(res,{order:{id:order.id,reference:order.reference,invoice_reference:order.invoice_reference,
          plan_id:order.plan_id,status,plan_name:order.plan_name,months:order.months,amount:order.amount,
          created_at:order.created_at,paid_at:order.paid_at,expires_at:order.expires_at}});
      }
      if (post && route === '/api/account') {
        requireUser(user);
        const name=field((await requestBody(req)).name,80);
        requireOk(name && name.length<=80,400,'Enter a display name.');
        await db.prepare('UPDATE users SET name=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM archived_customers WHERE user_id=users.id)').run(name,user.id);
        return json(res,{ ok:true });
      }
      if (get && route==='/api/trial') {
        requireUser(user);
        return json(res,{ trial:(await trialOf(user)) });
      }
      if (post && route==='/api/trial') {
        requireUser(user);limit(req,'trial',8);
        const {device,country,planId}=await requestBody(req);
        await transaction(db,async ()=>{
          await requirePresent(user.id);
          const settings=await storeSettings();
          requireOk(settings.trialEnabled,503,'New free trial requests are currently paused.');
          requireOk(trialDevices.has(device) && settings.regions.includes(country),400,'Choose a listed device and country.');
          const plan=planId && (typeof planId==='string' && planId.length<=36
            && await db.prepare('SELECT id,name FROM plans WHERE id=? AND enabled=1').get(planId));
          requireOk(!planId || plan,404,'This plan is unavailable.');
          requireOk((await db.prepare('INSERT OR IGNORE INTO trials(user_id,device,country) VALUES (?,?,?)').run(user.id,device,country)).changes,409,'A trial has already been requested for this account.');
          if(plan) await db.prepare('INSERT INTO trial_plans(user_id,plan_id,plan_name) VALUES (?,?,?)').run(user.id,plan.id,plan.name);
          await notifications.automatic('trial-request:'+user.id,user.email,'StreamHarbor TV: Trial request received',
            'We’ve received your trial request. Check the request status at '+new URL('/trial',base).href+'.');
        });
        return json(res,{ trial:(await trialOf(user)) },201);
      }
      if (post && route === '/api/checkout/quote') {
        limit(req,'quote',60);
        const { code, subtotal, discount, total } = (await quote(await requestBody(req)));
        return json(res,{ code, subtotal, discount, total });
      }
      if(post && route==='/api/invoices/request') {
        requireUser(user);
        limit(req,'invoice',8);
        const settings=(await storeSettings());
        requireOk(settings.invoiceEnabled,503,'Invoice requests are unavailable.');
        const body=await requestBody(req);
        requireOk(settings.regions.includes(body.country),400,'Choose a listed country.');
        const {plan,code,total}=(await quote(body));
        requireOk(body.expectedTotal===total,409,'The price changed. Review your total before requesting an invoice.');
        const invoice=(await transaction(db,async ()=>{
          await requirePresent(user.id);
          const existing=(await db.prepare(`SELECT id FROM invoice_requests WHERE user_id=? AND plan_id=? AND months=? AND
            connections=? AND country=? AND coupon=? AND amount=? AND status IN ('requested','contacted') ORDER BY rowid DESC LIMIT 1`)
            .get(user.id,plan.id,plan.months,plan.connections,body.country,code,total));
          if(existing) return existing.id;
          const count=(await db.prepare("SELECT count(*) AS total FROM invoice_requests WHERE user_id=? AND status IN ('requested','contacted')").get(user.id)).total;
          requireOk(count<5,409,'You already have several open requests. Contact support about a previous request first.');
          const id='INV-'+randomUUID().slice(0,13).replace('-','').toUpperCase();
          await db.prepare(`INSERT INTO invoice_requests(id,user_id,plan_id,plan_name,months,connections,country,coupon,amount)
            VALUES (?,?,?,?,?,?,?,?,?)`).run(id,user.id,plan.id,plan.name,plan.months,plan.connections,body.country,code,total);
          await notifications.automatic('invoice:'+id,user.email,'StreamHarbor TV: Invoice request received',
            'We received your invoice request.\nInvoice reference: '+id+'\nPass: '+plan.name+' ('+plan.months+' month(s))\nQuoted total: EUR '
            +(total/100).toFixed(2)+'\nNo payment has been taken. Continue with your reference in Live Chat'
            +(settings.whatsappEnabled && settings.whatsappNumber?' or WhatsApp.':'.'));
          return id;
        }));
        return json(res,{id:invoice,whatsapp:settings.whatsappEnabled?settings.whatsappNumber:'',total},201);
      }
      if (post && route === '/api/checkout') {
        requireUser(user);
        throw new HttpError(410,'Online checkout has ended. Prepare an invoice to continue.');
      }
      if (get && route === '/api/chat/unread') return json(res,{ unread:(await unread(chatIdentity(req,user))) });
      if (post && route === '/api/chat/typing') {
        limit(req,'chat-typing',60);
        const identity=chatIdentity(req,user);
        const {typing}=await requestBody(req);
        requireOk(typeof typing==='boolean',400,'Invalid typing state.');
        if (identity) await chat.setTyping(identity,'visitor',typing);
        return json(res,{ok:true});
      }
      if (post && route === '/api/chat/read') {
        const identity=chatIdentity(req,user);
        const {seen}=await requestBody(req);
        requireOk(Number.isSafeInteger(seen) && seen>0,400,'Invalid message reference.');
        if(identity) requireOk(await chat.markRead(identity,'visitor',seen),404,'This message is unavailable.');
        return json(res,{ unread:(await unread(identity)) });
      }
      if (route === '/api/chat' && (get || post)) {
        const guestToken=field(cookieOf(req,'yasir_chat'),100);
        const guest = !user && (guestToken || (post ? secret() : ''));
        if (!user && guest && !guestToken) cookie(res,'yasir_chat',guest,sessionLife,secure);
        const identity=user?{column:'user_id',key:user.id,subject:'user:'+user.id}
          :guest?{column:'guest_id',key:hash(guest),subject:'guest:'+hash(guest)}:null;
        if (post) {
          limit(req,'chat',24);
          const {action='message',message:rawMessage,language,topic,replyId,solved}=await requestBody(req);
          requireOk(['message','topic','feedback','agent'].includes(action),400,'Choose a valid chat action.');
          if(action==='feedback') {
            requireOk(Number.isSafeInteger(replyId) && replyId>0 && typeof solved==='boolean',400,'Choose Yes or No for a reply.');
            requireOk((await chat.resolve(identity,replyId,solved)).changes,404,'This reply is unavailable.');
          } else {
            const selected=action==='topic';
            const message=action==='agent'?agentRequestText(language):selected?supportTopicQuestion(topic,language):field(rawMessage,1000);
            if(selected) requireOk(message,400,'Choose an available support topic.');
            requireOk(message && message.length<=1000,400,'Write a message of 1–1000 characters.');
            // Only typed messages and handoff requests reach the owner inbox.
            // Quick-answer topic taps are auto-resolved and would only add noise.
            let alert=null;
            await transaction(db,async()=>{
              if(action==='message') await chat.setTyping(identity,'visitor',false);
              // A pending handoff or a fresh human reply both mean an agent is
              // handling the thread: the assistant must stay out of the way.
              if(await chat.existingHandoff(identity) || await chat.staffActive(identity)) {
                requireOk(!selected,409,'A support agent has been requested. Quick Answers are paused for this conversation.');
                if(action==='message') {
                  await chat.addVisitor(identity,message,user?.name || 'Guest');
                  alert={text:message,handoff:false};
                } else if(action==='agent') {
                  await chat.startHandoff(identity);
                }
                return;
              }
              const settings=action==='agent'?null:await storeSettings();
              requireOk(!selected || settings.autoAnswers,409,'Quick Answers are currently turned off.');
              const context=settings?{regions:settings.regions,trialHours:settings.trialHours,trialEnabled:settings.trialEnabled,
                invoiceEnabled:settings.invoiceEnabled,whatsappEnabled:Boolean(settings.whatsappEnabled && settings.whatsappNumber)}:undefined;
              const answer=action==='agent'?agentSupport(language):selected?supportTopicAnswer(topic,language,context)
                :answerSupport(message,language,context);
              const source=await chat.addVisitor(identity,message,user?.name || 'Guest');
              if(answer.topic==='handoff') {
                await chat.startHandoff(identity);
                await chat.queue(identity,source,answer);
                alert={text:message,handoff:true};
              } else {
                if(settings?.autoAnswers) await chat.queue(identity,source,answer);
                if(!selected && action==='message') alert=alert || {text:message,handoff:false};
              }
            });
            if(alert) await alerts.chat({subject:identity.subject,sender:user?.name || 'Guest',
              email:user?.email || '',text:alert.text,handoff:alert.handoff})
              .catch(error=>console.error('Chat alert:',error.code || error.name));
          }
        }
        return json(res,await chat.view(identity));
      }
      if (route==='/api/admin/reviews' && (get || post)) {
        requireOwner(user);
        if (get) return json(res,{reviews:await reviews.moderateQueue()});
        const {id,state,revision}=await requestBody(req);
        requireOk(typeof id==='string' && /^[a-f0-9-]{36}$/.test(id) && ['published','hidden'].includes(state)
          && Number.isSafeInteger(revision) && revision>=1,
          400,'Choose an existing review and a valid action.');
        await transaction(db,async()=>{
          requireOk((await reviews.change(id,state,revision)).changes,409,'This review changed. Refresh it before moderating.');
          await audit(user,'review.'+state,id);
        });
        catalog=undefined;
        return json(res,{ok:true});
      }
      if (get && route === '/api/admin/integrations') {
        requireOwner(user);
        limit(req,'integration-check',12);
        const checkMail=typeof smtp?.verify==='function'?()=>smtp.verify():null;
        const [database,mail,settings]=await Promise.allSettled([
          db.prepare('SELECT 1 AS ready').get(),checkMail?Promise.resolve().then(checkMail):undefined,storeSettings(),
        ]);
        const whatsapp=settings.status==='fulfilled' && settings.value.whatsappEnabled && settings.value.whatsappNumber;
        const mailState=!smtp?'unconfigured':!checkMail?'configured':mail.status==='fulfilled'?'connected':'unavailable';
        const mailDetail=mail.status==='rejected'?mailCheckFailure(mail.reason)
          :checkMail?'SMTP authentication check passed. No email was sent.'
          :smtp?'SMTP is configured but has no connection check.':'Set SMTP_URL and MAIL_FROM.';
        return json(res,{checks:[
          {label:cloud?'Turso database':'SQLite database',state:database.status==='fulfilled' && database.value.ready===1?'connected':'unavailable',
            detail:cloud?'Database read check on the configured Turso connection.':'Database read check on the local store.',
            ...(cloud?{url:'https://turso.tech/app'}:{})},
          {label:'Transactional email',state:mailState,detail:mailDetail},
          {label:'Secure login delivery',state:customerOps.deliveryState,
            detail:customerOps.secureDelivery?'Private access details are encrypted and shown only to the signed-in customer.'
              :'Set a valid ACCESS_DETAILS_KEY in the hosting environment to enable encrypted access details.'},
          {label:'Google sign-in',state:google?'configured':'unconfigured',
            detail:google?'Callback: '+google.redirect:'No Google OAuth client configured.',url:'https://console.cloud.google.com/'},
          {label:'Legacy Stripe',state:stripe?'configured':'unconfigured',
            detail:stripe?'Configured for historical orders only. New checkout is invoice-only.':'Not needed for new invoice-only orders.',url:'https://dashboard.stripe.com/'},
          {label:'WhatsApp support',state:whatsapp?'configured':'unconfigured',
            detail:whatsapp?'Enabled on the storefront. The link opens WhatsApp.':'Disabled or missing a public support number.',
            ...(whatsapp?{url:'https://wa.me/'+whatsapp}:{})},
        ]});
      }
      if (get && route === '/api/admin/chat/queue') {
        requireStaff(user);
        return json(res,{threads:await chat.threads()});
      }
      if (get && route === '/api/admin') {
        requireStaff(user);
        return json(res,await adminData.read(user,url));
      }
      if (get && route==='/api/admin/account') {
        requireOwner(user);
        limit(req,'admin-account',60);
        const id=field(url.searchParams.get('user'),80);
        requireOk(isCustomerId(id),400,'Choose a valid account.');
        return json(res,await adminData.customer(id));
      }
      if(post && ['/api/admin/account/notes','/api/admin/account/invoice','/api/admin/account/delete'].includes(route)) {
        requireOwner(user);
        const action=route.split('/').at(-1);
        limit(req,'account-'+action,action==='notes'?45:20);
        const input=await requestBody(req);
        if(action==='invoice') requireOk(smtp,503,'Configure the SMTP connection before sending an invoice.');
        const response=await transaction(db,async()=>{
          const saved=action==='notes'?await customerOps.saveNotes(input.userId,input.note)
            :action==='invoice'?await customerOps.issueInvoice(input):await customerOps.remove(input.userId,input.reference);
          await audit(user,({notes:'customer.notes-saved',invoice:'invoice.issued',delete:'customer.removed'})[action],saved.id || input.userId);
          return saved;
        });
        if(action==='delete') catalog=undefined;
        return json(res,response,action==='invoice'?201:200);
      }
      if (post && route==='/api/admin/mail/settings') {
        requireOwner(user);
        const input=await requestBody(req);
        const settings=await transaction(db,async()=>{
          const saved=await notifications.save(input);
          await audit(user,'email.settings-updated','notifications');
          return saved;
        });
        return json(res,{settings});
      }
      if ((get || post) && route==='/api/admin/mail/customer') {
        requireOwner(user);
        limit(req,post?'manual-email':'email-preview',post?20:60);
        const input=post?await requestBody(req):null;
        const id=field(get?url.searchParams.get('user'):input.userId,80);
        requireOk(/^[a-z0-9_-]{1,80}$/i.test(id),400,'Choose a valid account.');
        if(get) return json(res,await notifications.customer(id));
        requireOk(smtp,503,'Configure the SMTP connection before sending email.');
        const key=field(input.key,160);
        requireOk(key && key.length<=160,400,'Choose an email for this account.');
        const result=await transaction(db,async()=>{
          const queued=await notifications.manual(id,key,Date.now(),{subject:input.subject,body:input.body});
          await audit(user,'email.manually-queued',id+':'+key);
          return queued;
        });
        return json(res,result,202);
      }
      if (route === '/api/admin/chat' && (get || post)) {
        requireStaff(user);
        const thread=field(url.searchParams.get('thread'),64);
        const member=await db.prepare(`SELECT u.id AS user_id,NULL AS guest_id FROM users u WHERE u.id=?
          AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=u.id)`).get(thread);
        const target=member || await db.prepare('SELECT NULL AS user_id,guest_id FROM messages WHERE guest_id=? LIMIT 1').get(thread);
        requireOk(target,404,'Conversation not found.');
        const identity=target.user_id?{column:'user_id',key:target.user_id,subject:'user:'+target.user_id}
          :{column:'guest_id',key:target.guest_id,subject:'guest:'+target.guest_id};
        if (post) {
          const body=await requestBody(req);
          if(Object.hasOwn(body,'typing')) {
            limit(req,'staff-typing',60);
            requireOk(typeof body.typing==='boolean',400,'Invalid typing state.');
            await chat.setTyping(identity,'staff',body.typing);
            return json(res,{ok:true});
          }
          if(Object.hasOwn(body,'seen')) {
            requireOk(Number.isSafeInteger(body.seen) && body.seen>0,400,'Invalid message reference.');
            requireOk(await chat.markRead(identity,'staff',body.seen),404,'This message is unavailable.');
            return json(res,{ok:true});
          }
          const message=field(body.message,1000);
          requireOk(message && message.length<=1000,400,'Write a message of 1–1000 characters.');
          requireOk(!looksPrivate(message),400,'Send passwords or codes through secure access delivery, not chat.');
          await transaction(db,async()=>{
            if(target.user_id) await requirePresent(target.user_id);
            await db.prepare("INSERT INTO messages(user_id,guest_id,sender,body,name) VALUES (?,?,'staff',?,?)").run(target.user_id,target.guest_id,message,'StreamHarbor Support');
            await chat.dropPendingAnswers(identity);
            await chat.finishHandoff(identity.subject);
            await chat.setTyping(identity,'staff',false);
          });
        }
        return json(res,await chat.staffHistory(identity));
      }
      if (post && route === '/api/admin/activate') {
        requireStaff(user);
        const body=await requestBody(req);
        const order=(await orderOf(field(body.id,36)));
        requireOk(order?.status==='paid',409,'Only paid orders can be activated.');
        const note=field(body.note,1000),access=field(body.access,500),details=customerOps.deliveryInput(body.details);
        requireOk(note.length<=1000 && access.length<=500 && (note || access || details),400,'Enter setup instructions, an access link or private login details.');
        requireOk(!looksPrivate(note),400,'Put passwords in private login details, not setup notes.');
        if (access) {
          let link; try { link=new URL(access); } catch { throw new HttpError(400,'Use a valid HTTPS access link.'); }
          requireOk(link.protocol==='https:' && !link.username && !link.password &&
            ![...link.searchParams.keys()].some(key=>/^(user(?:name)?|pass(?:word)?|token|key|auth|secret|code|access[_-]token|api[_-]key)$/i.test(key)),
            400,'Use a non-secret HTTPS link. Put credential-bearing links in private login details.');
        }
        const expires=expirationFrom(order.months);
        await transaction(db,async ()=>{
          await requirePresent(order.user_id);
          requireOk((await db.prepare("UPDATE orders SET status='active',expires_at=?,access_url=?,setup_note=? WHERE id=? AND status='paid'")
            .run(expires,access || null,note || null,order.id)).changes,409,'This order is no longer waiting for activation.');
          await customerOps.saveDetails('order',order.id,order.user_id,details);
          await audit(user,'order.activated',order.id);
          await notifications.automatic('active:'+order.id,(await userOf(order.user_id)).email,'StreamHarbor TV: Your order is delivered',
            'Order reference: '+order.reference+'\nPass: '+order.plan_name+'\nAccess ends on '+expires.slice(0,10)+' (UTC).'
              +'\nSign in to view your private login details or setup instructions:\n'+new URL('/account#order-'+order.reference,base).href);
        });
        return json(res,{ ok:true });
      }
      if (post && route === '/api/admin/trial') {
        requireStaff(user);
        const body=await requestBody(req);
        const id=field(body.id,80), action=body.action, note=field(body.note,1500),details=customerOps.deliveryInput(body.details);
        if(body.create===true) requireOwner(user);
        requireOk(isCustomerId(id) && ['active','declined'].includes(action) && note.length<=1500 &&
          (action==='active'?(note || details):!details),400,'Enter setup instructions or private login details to activate this trial.');
        requireOk(!looksPrivate(note),400,'Put passwords in private login details, not trial notes.');
        await transaction(db,async ()=>{
          await requirePresent(id);
          const starts=action==='active',settings=starts?await storeSettings():null;
          if(body.create===true && starts && !await db.prepare('SELECT 1 FROM trials WHERE user_id=?').get(id)) {
            await customerOps.customer(id);
            requireOk(trialDevices.has(body.device) && settings.regions.includes(body.country),400,'Choose a supported device and country.');
            await db.prepare('INSERT INTO trials(user_id,device,country) VALUES (?,?,?)').run(id,body.device,body.country);
          }
          const expires=starts?new Date(Date.now()+settings.trialHours*3_600_000).toISOString():null;
          requireOk((await db.prepare("UPDATE trials SET status=?,note=?,expires_at=? WHERE user_id=? AND status='pending'").run(action,note || null,expires,id)).changes,409,'This trial was already reviewed.');
          if(starts) await customerOps.saveDetails('trial',id,id,details);
          await audit(user,'trial.'+action,id);
          await notifications.automatic((starts?'trial-start:':'trial-declined:')+id,(await userOf(id)).email,
            starts?'StreamHarbor TV: Your trial has started':'StreamHarbor TV: Trial request update',
            (starts?'Your free trial is active until '+expires.slice(0,16).replace('T',' ')+' UTC. Sign in for your private login details or setup instructions.'
              :'We reviewed your trial request. See the status in your account.')+'\n'+new URL('/trial',base).href);
        });
        return json(res,{ ok:true });
      }
      if (post && route === '/api/admin/refund') {
        requireOwner(user);
        const body=await requestBody(req);
        const order=(await orderOf(field(body.id,36)));
        requireOk(order && ['paid','active'].includes(order.status),409,'This order cannot be refunded.');
        if (order.mode==='stripe') {
          requireOk(stripe && order.payment_ref,503,'Stripe is not available.');
          const refund=await stripe.refunds.create({ payment_intent:order.payment_ref },{ idempotencyKey:'refund-'+order.id });
          requireOk(refund.status==='succeeded',409,'Stripe has not confirmed the refund. Check the Stripe Dashboard.');
        } else requireOk(body.refundedOffline===true,400,'Confirm that the refund was already sent outside StreamHarbor TV.');
        await transaction(db,async ()=>{
          if (!(await db.prepare("UPDATE orders SET status='refunded',access_url=NULL,setup_note=NULL WHERE id=? AND status IN ('paid','active')").run(order.id)).changes) return;
          await db.prepare("DELETE FROM private_access_details WHERE scope='order' AND entity_id=?").run(order.id);
          await audit(user,'order.refunded',order.id);
          await notifications.automatic('refund:'+order.id,(await userOf(order.user_id)).email,'StreamHarbor TV: Order refunded',
            'Order reference: '+order.reference+'\nYour order was refunded.');
        });
        return json(res,{ ok:true });
      }
      if (post && route === '/api/admin/plan') {
        requireOwner(user);
        const { id,name,months,amount,connections,enabled }=await requestBody(req);
        requireOk((id===null || typeof id==='string') && typeof name==='string' && name.trim() && name.length<=40 &&
          Number.isInteger(months) && months>=1 && months<=60 &&
          Number.isInteger(amount) && amount>=100 && amount<=100000 && Number.isInteger(connections) && connections>=1 && connections<=10 &&
          typeof enabled==='boolean',400,'Name, valid amount and 1–10 devices are required.');
        await transaction(db,async ()=>{
          const other=(await db.prepare('SELECT id FROM plans WHERE months=?').get(months));
          requireOk(!other || other.id===id,409,'There is already a plan for this duration.');
          if(id===null) {
            const planId='pass-'+randomUUID().slice(0,13).replace('-','');
            await db.prepare('INSERT INTO plans(id,name,months,amount,connections,enabled) VALUES (?,?,?,?,?,?)')
              .run(planId,name.trim(),months,amount,connections,Number(enabled));
            await audit(user,'plan.created',planId);
          } else {
            requireOk((await db.prepare('UPDATE plans SET name=?,months=?,amount=?,connections=?,enabled=? WHERE id=?')
              .run(name.trim(),months,amount,connections,Number(enabled),id)).changes,404,'Plan not found.');
            await audit(user,'plan.updated',id);
          }
        });
        catalog=undefined;
        return json(res,{ ok:true });
      }
      if(post && route==='/api/admin/storefront') {
        requireOwner(user);
        const storefront=normalizeStorefront(await requestBody(req));
        requireOk(storefront,400,'Choose an available scene and enter valid plain text within the field limits.');
        await transaction(db,async()=>{
          await db.prepare("INSERT INTO store_settings(key,value) VALUES ('storefront',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(JSON.stringify(storefront));
          await audit(user,'settings.updated','storefront');
        });
        catalog=undefined;
        return json(res,{storefront});
      }
      if(post && route==='/api/admin/settings') {
        requireOwner(user);
        const {whatsappNumber,whatsappEnabled,invoiceEnabled,autoAnswers,supportEmail,trialEnabled,trialHours,regionCodes}=await requestBody(req);
        const phone=normalizePhone(whatsappNumber), email=emailOf(supportEmail);
        requireOk([whatsappEnabled,invoiceEnabled,autoAnswers].every(value=>typeof value==='boolean') &&
          (trialEnabled===undefined || typeof trialEnabled==='boolean'),400,'Choose a valid setting for each feature.');
        requireOk(phone ? phonePattern.test(phone) : !whatsappEnabled,400,'Enter a valid international WhatsApp number or turn off WhatsApp links.');
        requireOk(!email || (email.length<=254 && /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)),400,'Enter a valid support email.');
        requireOk(trialHours===undefined || Number.isInteger(trialHours) && trialHours>=1 && trialHours<=168,400,'Trial duration must be 1–168 whole hours.');
        const override=regionCodes===undefined?undefined:parseRegionCodes(regionCodes);
        requireOk(override!==null,400,'Use up to 40 valid two-letter country codes (for example, GB, IE, PK). Leave blank to use the hosting defaults.');
        await transaction(db,async ()=>{
          const save=db.prepare('INSERT INTO store_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
          for(const [key,value] of Object.entries({whatsappNumber:phone,whatsappEnabled,invoiceEnabled,autoAnswers,supportEmail:email})) await save.run(key,String(value));
          if(trialEnabled!==undefined) await save.run('trialEnabled',String(trialEnabled));
          if(trialHours!==undefined) await save.run('trialHours',String(trialHours));
          if(override!==undefined) await save.run('regionCodes',override.join(', '));
          await audit(user,'settings.updated','store-settings');
        });
        catalog=undefined;
        return json(res,{settings:(await storeSettings())});
      }
      if (post && route==='/api/admin/invoice/paid') {
        requireOwner(user);
        const {id,received}=await requestBody(req);
        requireOk(typeof id==='string' && /^INV-[0-9A-F]{12}$/.test(id) && received===true,400,'Confirm receipt of the offline payment.');
        const receipt=await transaction(db,async()=>{
          const invoice=await db.prepare('SELECT i.*,u.email FROM invoice_requests i JOIN users u ON u.id=i.user_id WHERE i.id=?').get(id);
          requireOk(invoice,404,'Invoice request not found.');
          await requirePresent(invoice.user_id);
          const existing=await db.prepare(`SELECT o.id AS orderId,r.reference FROM orders o
            JOIN order_references r ON r.order_id=o.id WHERE o.mode='support-invoice' AND o.payment_ref=?`).get(id);
          if(existing) return existing;
          requireOk(invoice.status!=='closed',409,'Reopen this invoice request before recording payment.');
          const order=randomUUID();
          await db.prepare("INSERT INTO orders(id,user_id,plan_id,plan_name,months,amount,connections,mode,status,payment_ref,paid_at) VALUES (?,?,?,?,?,?,?,'support-invoice','paid',?,?)")
            .run(order,invoice.user_id,invoice.plan_id,invoice.plan_name,invoice.months,invoice.amount,invoice.connections,id,new Date().toISOString());
          await db.prepare('INSERT INTO order_regions(order_id,country) VALUES (?,?)').run(order,invoice.country);
          await db.prepare("UPDATE invoice_requests SET status='closed' WHERE id=?").run(id);
          await audit(user,'invoice.payment-recorded',id);
          const {reference}=await db.prepare('SELECT reference FROM order_references WHERE order_id=?').get(order);
          await notifications.automatic('receipt:'+order,invoice.email,'StreamHarbor TV: Order confirmed',
            'We recorded payment for your invoice.\nOrder reference: '+reference+'\nInvoice reference: '+id+'\nPass: '+invoice.plan_name
            +'\nAmount paid: EUR '+(invoice.amount/100).toFixed(2)+'\nYour device setup will appear after activation.\n'+confirmationUrl(reference));
          return {orderId:order,reference};
        });
        return json(res,receipt);
      }
      if(post && route==='/api/admin/invoice') {
        requireStaff(user);
        const {id,status, note}=await requestBody(req);
        const memo=field(note,1000);
        requireOk(typeof id==='string' && /^INV-[0-9A-F]{12}$/.test(id) && ['requested','contacted','closed'].includes(status) &&
          memo.length<=1000,400,'Invalid invoice update.');
        await transaction(db,async ()=>{
          requireOk(!(await db.prepare("SELECT id FROM orders WHERE mode='support-invoice' AND payment_ref=?").get(id)),409,'This invoice has a recorded payment. Manage the linked order instead.');
          requireOk((await db.prepare(`UPDATE invoice_requests SET status=?,staff_note=? WHERE id=?
            AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=invoice_requests.user_id)`).run(status,memo,id)).changes,404,'Invoice request not found.');
          await audit(user,'invoice.'+status,id);
        });
        return json(res,{ok:true});
      }
      if (post && route === '/api/admin/coupon') {
        requireOwner(user);
        const body=await requestBody(req);
        const code=couponCode(body.code);
        const date=field(body.expiry,10);
        const expires=date?new Date(date+'T00:00:00.000Z'):null;
        requireOk(validCode(code) && Number.isInteger(body.percent) && body.percent>=1 && body.percent<=90 &&
          typeof body.enabled==='boolean' && (!date || (/^\d{4}-\d{2}-\d{2}$/.test(date) &&
            Number.isFinite(expires.valueOf()) && expires.toISOString().slice(0,10)===date)),400,'Enter a 3–32 character coupon code, a 1–90% discount and a valid expiry date.');
        if(expires) expires.setUTCDate(expires.getUTCDate()+1);
        await transaction(db,async ()=>{
          await db.prepare(`INSERT INTO coupons(code,percent,expires_at,enabled) VALUES (?,?,?,?)
            ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,expires_at=excluded.expires_at,enabled=excluded.enabled`)
            .run(code,body.percent,expires?.toISOString() || null,Number(body.enabled));
          await audit(user,'coupon.saved',code);
        });
        return json(res,{ ok:true });
      }
      if (post && route === '/api/admin/role') {
        requireOwner(user);
        const { id,role }=await requestBody(req);
        requireOk(typeof id==='string' && ['support','customer'].includes(role),400,'Invalid role.');
        await transaction(db,async ()=>{
          requireOk((await db.prepare(`UPDATE users SET role=? WHERE id=? AND role!='owner'
            AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=users.id)`).run(role,id)).changes,404,'Eligible account not found.');
          await audit(user,'role.'+role,id);
        });
        return json(res,{ ok:true });
      }
      throw new HttpError(404,'Page not found.');
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      if (!(error instanceof HttpError)) console.error(req.method,req.url?.split('?')[0],error.message);
      json(res,{ error:error instanceof HttpError ? error.message : 'The request could not be completed.' },error.status || 500);
    }
  });
  server.once('close',()=>{
    (async()=>{
      try { if(stopMailWorker) await stopMailWorker(); }
      finally { await db.close(); }
    })().catch(error=>console.error('Store shutdown:',error.code || error.name));
  });
  return server;
}

export async function startServer() {
  const host=process.env.HOST || (isProduction(process.env)?'0.0.0.0':'127.0.0.1');
  const origin=deploymentOrigin(process.env);
  const app=await createApp();
  const port=Number(process.env.PORT || 3000);
  app.listen(port,host,()=>console.log('StreamHarbor TV listening on '+host+':'+(app.address()?.port ?? port)+' for '+origin.origin));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.close());
}

if (import.meta.main) await startServer();
