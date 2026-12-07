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
export function mailCheckFailure(error) {
  const code=error?.code;
  if(code==='EAUTH') return 'SMTP authentication failed. Check the full mailbox address and mailbox password in SMTP_URL.';
  if(['ETIMEDOUT','ECONNECTION','ECONNREFUSED','EDNS','ENOTFOUND'].includes(code)) {
    return 'The SMTP server could not be reached. Confirm the server name and whether your hosting plan allows the outbound SMTP port.';
  }
  if(['ETLS','EPROTO','ESOCKET'].includes(code)) return 'SMTP could not establish a secure connection. Check that the SMTP port and encryption mode match.';
  return 'The SMTP connection check failed. Review the mail settings and hosting logs.';
}

function smtpTransport(connection) {
  const invalid=()=>new Error('SMTP_URL must use smtp:// or smtps:// with a server and URL-encoded mailbox credentials.');
  let url, user, pass;
  try {
    url=new URL(connection);
    user=decodeURIComponent(url.username);
    pass=decodeURIComponent(url.password);
  } catch { throw invalid(); }
  if(!['smtp:','smtps:'].includes(url.protocol) || !url.hostname || !user || !pass ||
    !['','/'].includes(url.pathname) || url.search || url.hash || url.port==='0') throw invalid();
  const secure=url.protocol==='smtps:';
  return nodemailer.createTransport({
    host:url.hostname,port:Number(url.port || (secure?465:587)),secure,requireTLS:!secure,
    auth:{user,pass},disableFileAccess:true,disableUrlAccess:true,
    connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,
  });
}

export function integrations(env, base) {
  if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) {
    throw new Error('Configure both Stripe secrets, or neither.');
  }
  if (env.SMTP_URL && !env.MAIL_FROM?.trim()) throw new Error('MAIL_FROM is required for email delivery.');
  const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1 }) : null;
  const smtp=env.SMTP_URL ? smtpTransport(env.SMTP_URL) : null;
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
