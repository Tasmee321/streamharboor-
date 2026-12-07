import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import nodemailer from 'nodemailer';
import Stripe from 'stripe';
import { transaction } from './store.js';
import { queuedMail } from './mail-templates.js';

const derive = promisify(scrypt);
const forexMemo=new Map();
const eurozone=new Set('AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' '));
const localCurrencies={GB:'GBP',US:'USD',CA:'CAD',PK:'PKR',AE:'AED',CH:'CHF',AU:'AUD',NZ:'NZD',IN:'INR',SA:'SAR',NO:'NOK',SE:'SEK',DK:'DKK',PL:'PLN',TR:'TRY',ZA:'ZAR',BR:'BRL',MX:'MXN',JP:'JPY',SG:'SGD'};
export async function regionalPrice(country) {
  const currency=eurozone.has(country)?'EUR':localCurrencies[country];
  if(!currency) return {currency:null,rate:null};
  if(currency==='EUR') return {currency,rate:1};
  const old=forexMemo.get(currency);
  if(old?.freshUntil>Date.now()) return old.quote;
  try {
    const reply=await fetch('https://api.frankfurter.dev/v2/rate/EUR/'+currency,{signal:AbortSignal.timeout(3000)});
    if(!reply.ok) throw new Error('Rate unavailable');
    const {rate,date,base,quote}=await reply.json();
    if(base!=='EUR' || quote!==currency || !Number.isFinite(rate) || rate<=0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid rate');
    const snapshot={currency,rate,date};
    forexMemo.set(currency,{quote:snapshot,freshUntil:Date.now()+21600_000,usableUntil:Date.now()+86400_000});
    return snapshot;
  } catch {
    return old?.usableUntil>Date.now()?old.quote:{currency,rate:null};
  }
}
export const secret = () => randomBytes(32).toString('base64url');
export const hash = (value) => createHash('sha256').update(value).digest('hex');

export async function passwordHash(password, salt = secret()) {
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

export async function passwordMatches(password, encoded) {
  const [salt, hex] = (encoded || '').split(':');
  const expected = salt && hex ? Buffer.from(hex, 'hex') : Buffer.alloc(64);
  const actual = await derive(password, salt || 'invalid-user-password', 64);
  return timingSafeEqual(expected, actual) && Boolean(encoded);
}
const brevoCodes=new Set(['unauthorized','permission_denied','invalid_parameter','not_enough_credits','account_under_validation',
  'missing_parameter','forbidden','ip_not_authorized','sender_not_authorized','transactional_disabled']);
async function brevoFailure(result) {
  let code='BREVO_HTTP_'+result.status;
  try {
    const payload=await result.json();
    const message=typeof payload?.message==='string'?payload.message.slice(0,500):'';
    const providerCode=typeof payload?.code==='string'?payload.code:'';
    if (/\b(?:ip address(?:es)?|trusted ips?|authori[sz]ed ips?|ip allowlist|unrecogni[sz]ed ip)\b/i.test(message)) code+='_IP_NOT_AUTHORIZED';
    else if (/(?:sender.{0,60}(?:verif|invalid|not valid|authorized|not allowed)|(?:invalid|unverified|unauthorized).{0,25}sender)/i.test(message)) code+='_SENDER_NOT_AUTHORIZED';
    else if (/(?:transactional|smtp).{0,45}(?:disabled|deactivat|not activat|suspend)/i.test(message)) code+='_TRANSACTIONAL_DISABLED';
    else if (brevoCodes.has(providerCode)) code+='_'+providerCode.toUpperCase();
  } catch { /* Preserve the HTTP status when no structured error is available. */ }
  return Object.assign(new Error('Brevo API request failed.'),{code});
}
export function brevoMailer(apiKey, sender, send=fetch) {
  const value=sender.trim();
  const address=value.match(/^(.*?)<([^<>]+)>$/);
  const from={name:address?.[1].trim() || 'StreamHarbor TV',email:address?.[2].trim() || value};
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from.email)) throw new Error('MAIL_FROM must contain a valid Brevo-verified email address.');
  async function request(path,body) {
    let result;
    try {
      result=await send('https://api.brevo.com/v3/'+path,{method:body?'POST':'GET',redirect:'error',
        headers:{'api-key':apiKey.trim(),accept:'application/json',...(body?{'content-type':'application/json'}:{})},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});
    } catch(error) {
      const code=error.name==='TimeoutError'?'BREVO_TIMEOUT':'BREVO_CONNECTION_FAILED';
      throw Object.assign(new Error('Could not connect to the Brevo API.'),{code});
    }
    if(!result.ok) throw await brevoFailure(result);
  }
  function transactional({to,subject,text,html},sandbox=false) {
    return request('smtp/email',{sender:from,to:[{email:to}],subject,textContent:text,
      ...(html?{htmlContent:html}:{}),...(sandbox?{headers:{'X-Sib-Sandbox':'drop'}}:{})});
  }
  return {
    verify:()=>request('account'),
    checkDelivery:()=>transactional({to:from.email,subject:'StreamHarbor TV email configuration check',
      text:'Sandbox check only. This message is not delivered.'},true),
    sendMail:mail=>transactional(mail),
  };
}

export function mailCheckFailure(error) {
  const code=error?.code;
  if(typeof code!=='string' || !/^BREVO_(?:HTTP_\d{3}(?:_[A-Z_]+)?|TIMEOUT|CONNECTION_FAILED)$/.test(code)) {
    if(code==='EAUTH') return 'SMTP authentication failed. Verify the SMTP login and SMTP key in Hostinger.';
    if(['ETIMEDOUT','ECONNECTION','ECONNREFUSED'].includes(code)) return 'The SMTP server could not be reached. Confirm that your hosting plan allows its outbound SMTP port.';
    return 'The email provider check failed. Review the server logs and verify the provider configuration.';
  }
  let action='Check the Brevo transactional email status, the verified sender, and any recent blocked API IPs.';
  if(code.endsWith('_IP_NOT_AUTHORIZED')) action='In Brevo → Security → Authorized IPs, check Unauthorized IP addresses for the Hostinger outbound IP. Keep IP protection enabled.';
  else if(code.endsWith('_SENDER_NOT_AUTHORIZED')) action='Verify the sender in Brevo → Senders, Domains & Dedicated IPs and match that address in MAIL_FROM.';
  else if(code.endsWith('_TRANSACTIONAL_DISABLED') || code.endsWith('_ACCOUNT_UNDER_VALIDATION')) action='Check the transactional email account status in Brevo and complete any required account review.';
  else if(code.endsWith('_NOT_ENOUGH_CREDITS')) action='Check the Brevo email credits and sending limit.';
  else if(code.startsWith('BREVO_HTTP_401')) action='Check that Hostinger has a valid Brevo API key in BREVO_API_KEY, not an SMTP key.';
  else if(code.endsWith('_TIMEOUT') || code.endsWith('_CONNECTION_FAILED')) action='Check whether the hosting server can reach api.brevo.com over HTTPS.';
  return action+' Provider code: '+code+'.';
}

export function integrations(env, base) {
  if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) {
    throw new Error('Configure both Stripe secrets, or neither.');
  }
  if (env.SMTP_URL && env.BREVO_API_KEY) throw new Error('Choose either BREVO_API_KEY or SMTP_URL, not both.');
  if ((env.SMTP_URL || env.BREVO_API_KEY) && !env.MAIL_FROM) throw new Error('MAIL_FROM is required for email delivery.');
  const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1 }) : null;
  let smtp=env.BREVO_API_KEY ? brevoMailer(env.BREVO_API_KEY,env.MAIL_FROM) : null;
  if(env.SMTP_URL) {
    const url=new URL(env.SMTP_URL);
    if(!['smtp:','smtps:'].includes(url.protocol) || !url.hostname || !url.username || !url.password) {
      throw new Error('SMTP_URL must include an SMTP server and credentials.');
    }
    const secure=url.protocol==='smtps:';
    smtp=nodemailer.createTransport({
      host:url.hostname,port:Number(url.port || (secure?465:587)),secure,requireTLS:!secure,
      auth:{user:decodeURIComponent(url.username),pass:decodeURIComponent(url.password)},
      disableFileAccess:true,disableUrlAccess:true,
      connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,
    });
  }
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? {
    id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET,
    redirect: new URL('/api/oauth/google/callback', base).href,
  } : null;
  return { stripe, smtp, google };
}

export async function queueMail(db, key, to, subject, body) {
  await db.prepare('INSERT OR IGNORE INTO mail(message_key,recipient,subject,body) VALUES (?,?,?,?)').run(key, to, subject, body);
}
export function createMailBudget(db, limit) {
  const usage=db.prepare('SELECT count(*) AS used FROM mail_attempts WHERE started>?');
  const span=24*60*60*1000;
  return {
    async status(now=Date.now()) { return {limit,used:(await usage.get(now-span)).used}; },
    async reserve(now=Date.now()) {
      return (await transaction(db,async ()=>{
        const since=now-span;
        await db.prepare('DELETE FROM mail_attempts WHERE started<=?').run(since);
        if((await usage.get(since)).used>=limit) return false;
        await db.prepare('INSERT INTO mail_attempts(started) VALUES (?)').run(now);
        return true;
      }));
    },
  };
}

export function startMailWorker(db, smtp, from, base, budget) {
  let running=null, stopping=false;
  async function work() {
    try {
      const now = new Date();
      const threshold = new Date(now.valueOf() + 3 * 86400_000);
      const expiring = (await db.prepare(`SELECT orders.id,users.email,orders.expires_at,r.reference FROM orders JOIN users ON users.id=orders.user_id
        JOIN order_references r ON r.order_id=orders.id
        WHERE orders.mode IN ('stripe','support-invoice') AND orders.status='active' AND expires_at BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM mail WHERE message_key='expiry:' || orders.id) LIMIT 100`).all(now.toISOString(),threshold.toISOString()));
      for (const order of expiring) await queueMail(db, 'expiry:' + order.id, order.email, 'StreamHarbor TV: Your pass expires soon',
        'Order reference: '+order.reference+'\nYour current pass expires on '+order.expires_at.slice(0,10)
          +'. You can choose a new pass at '+new URL('/#plans',base).href);
      if (!smtp) return;
      const pending = (await db.prepare(`SELECT * FROM mail WHERE status='queued' AND next_attempt <= ? AND NOT EXISTS
        (SELECT 1 FROM orders WHERE orders.mode NOT IN ('stripe','support-invoice') AND substr(mail.message_key,instr(mail.message_key,':')+1)=orders.id)
        ORDER BY id LIMIT 10`).all(Date.now()));
      for (const message of pending) {
        if(stopping) break;
        const lease=Date.now()+120000;
        const claim=await db.prepare("UPDATE mail SET next_attempt=? WHERE id=? AND status='queued' AND next_attempt<=? RETURNING id")
          .get(lease,message.id,Date.now());
        if(!claim) continue;
        if(!await budget.reserve()) {
          await db.prepare("UPDATE mail SET next_attempt=? WHERE id=? AND next_attempt=?").run(message.next_attempt,message.id,lease);
          break;
        }
        try {
          await smtp.sendMail({from,to:message.recipient,...queuedMail({
            base,key:message.message_key,subject:message.subject,text:message.body,
          })});
          await db.prepare("UPDATE mail SET status='sent',attempts=attempts+1 WHERE id=?").run(message.id);
        } catch (error) {
          const count = message.attempts + 1;
          await db.prepare('UPDATE mail SET status=?,attempts=?,next_attempt=? WHERE id=?')
            .run(count >= 5 ? 'failed' : 'queued', count, Date.now() + 60000 * 2 ** count, message.id);
          console.error('Email delivery failed:', error.code || error.name);
        }
      }
    } catch (error) {
      console.error('Email worker:', error.message);
    }
  }
  const timer=setInterval(()=>{
    if(!running && !stopping) running=work().finally(()=>{running=null;});
  },15000);
  timer.unref();
  return async()=>{stopping=true;clearInterval(timer);await running;};
}
