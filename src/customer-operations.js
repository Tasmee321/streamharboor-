import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { queueMail } from './services.js';

const detailsLimit=1500;
const algorithm='aes-256-gcm';
const cipherOptions={authTagLength:16};
export const trialDevices=['Smart TV','Fire TV','Android','iOS','Windows','macOS','Other'];
export const isCustomerId=(id)=>typeof id==='string' && /^[a-z0-9_-]{1,80}$/i.test(id);
export const looksPrivate=(text)=>/(?:^|[\s?&;,])(?:password|passwd|pwd|otp|verification[ _-]code|api[ _-]key|access[ _-]token)\s*[:=]/i.test(text);
export const hasWebAddress=(text)=>/\b(?:https?:\/\/|ftp:\/\/|www\.)/i.test(text);
export const archivedEmail=(email)=>typeof email==='string' && email.endsWith('@example.invalid');

function createVault(value) {
  if(!value?.trim()) return null;
  const encoded=value.trim(), key=Buffer.from(encoded,'base64');
  if(key.length!==32 || key.toString('base64')!==encoded) throw new Error('ACCESS_DETAILS_KEY must be a base64-encoded 32-byte key.');
  const aad=(scope,entity,customer)=>Buffer.from(['streamharbor-access-v1',scope,entity,customer].join('\0'));
  return {
    seal(scope,entity,customer,details) {
      const iv=randomBytes(12);
      const cipher=createCipheriv(algorithm,key,iv,cipherOptions);
      cipher.setAAD(aad(scope,entity,customer));
      const body=Buffer.concat([cipher.update(details,'utf8'),cipher.final()]);
      return [iv,cipher.getAuthTag(),body].map(value=>value.toString('base64url')).join('.');
    },
    open(scope,entity,customer,sealed) {
      const parts=sealed.split('.');
      if(parts.length!==3 || sealed.length>detailsLimit*6) return null;
      try {
        const [iv,tag,body]=parts.map(value=>Buffer.from(value,'base64url'));
        if(iv.length!==12 || tag.length!==16) return null;
        const decipher=createDecipheriv(algorithm,key,iv,cipherOptions);
        decipher.setAAD(aad(scope,entity,customer));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(body),decipher.final()]).toString('utf8');
      } catch { return null; }
    },
  };
}

export function createCustomerOperations({db,base,requireOk,storeSettings,key}) {
  let vault,deliveryState='unconfigured';
  try {
    vault=createVault(key);
    if(vault) deliveryState='configured';
  } catch {
    deliveryState='unavailable';
    console.error('Private login delivery: ACCESS_DETAILS_KEY must be a base64-encoded 32-byte key.');
  }
  function deliveryInput(value) {
    requireOk(value===undefined || typeof value==='string' && value.length<=detailsLimit,400,'Use up to 1,500 characters for private login details.');
    const details=value?.trim() || '';
    requireOk(!details || vault,503,'Set ACCESS_DETAILS_KEY before saving private login details.');
    return details;
  }
  async function customer(id) {
    requireOk(isCustomerId(id),400,'Choose a valid customer.');
    const target=await db.prepare(`SELECT u.id,u.email,u.name,c.reference FROM users u JOIN customer_references c ON c.user_id=u.id
      WHERE u.id=? AND u.role='customer' AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=u.id)`).get(id);
    requireOk(target,404,'Customer account not found.');
    return target;
  }
  async function saveDetails(scope,entity,id,details) {
    if(details) await db.prepare('INSERT INTO private_access_details(scope,entity_id,user_id,sealed) VALUES (?,?,?,?)')
      .run(scope,entity,id,vault.seal(scope,entity,id,details));
  }
  async function reveal(id,scope,entity) {
    const now=new Date().toISOString();
    const statement=scope==='trial'
      ? "SELECT d.sealed FROM private_access_details d JOIN trials t ON t.user_id=d.entity_id AND t.user_id=d.user_id WHERE d.scope='trial' AND d.user_id=? AND d.entity_id=? AND t.status='active' AND t.expires_at>?"
      : "SELECT d.sealed FROM private_access_details d JOIN orders o ON o.id=d.entity_id AND o.user_id=d.user_id WHERE d.scope='order' AND d.user_id=? AND d.entity_id=? AND o.status='active' AND o.expires_at>?" ;
    const record=await db.prepare(statement).get(id,entity,now);
    requireOk(record,404,'Private login details are not available for this access.');
    const details=vault?.open(scope,entity,id,record.sealed);
    requireOk(details,503,'Private login details are temporarily unavailable. Contact support.');
    return {details};
  }
  async function saveNotes(id,note) {
    await customer(id);
    requireOk(typeof note==='string' && note.length<=4000,400,'Use up to 4,000 characters for private notes.');
    requireOk(!looksPrivate(note),400,'Do not store passwords or verification codes in notes. Use private login details when delivering access.');
    await db.prepare(`INSERT INTO customer_notes(user_id,note) VALUES (?,?) ON CONFLICT(user_id)
      DO UPDATE SET note=excluded.note,updated_at=CURRENT_TIMESTAMP`).run(id,note.trim());
    return {ok:true};
  }
  async function issueInvoice({userId,planId,country,amount,message=''}) {
    const target=await customer(userId);
    const settings=await storeSettings();
    requireOk(Number.isSafeInteger(amount) && amount>=100 && amount<=100000 &&
      typeof planId==='string' && planId.length<=36 && settings.regions.includes(country),400,'Choose a plan, country and quote between €1 and €1,000.');
    requireOk(typeof message==='string' && message.length<=1000 && !looksPrivate(message) && !hasWebAddress(message),
      400,'Use plain text up to 1,000 characters, without passwords or links.');
    const plan=await db.prepare('SELECT id,name,months,connections FROM plans WHERE id=? AND enabled=1').get(planId);
    requireOk(plan,409,'This plan is no longer available.');
    const same=await db.prepare(`SELECT id FROM invoice_requests WHERE user_id=? AND plan_id=? AND months=? AND connections=?
      AND country=? AND coupon='' AND amount=? AND status IN ('requested','contacted') ORDER BY rowid DESC LIMIT 1`)
      .get(userId,plan.id,plan.months,plan.connections,country,amount);
    const id=same?.id || 'INV-'+randomUUID().slice(0,13).replace('-','').toUpperCase();
    if(!same) {
      const count=(await db.prepare("SELECT count(*) AS total FROM invoice_requests WHERE user_id=? AND status IN ('requested','contacted')").get(userId)).total;
      requireOk(count<5,409,'This customer already has five open invoices. Close or use an existing invoice first.');
      await db.prepare(`INSERT INTO invoice_requests(id,user_id,plan_id,plan_name,months,connections,country,coupon,amount)
        VALUES (?,?,?,?,?,?,?,'',?)`).run(id,userId,plan.id,plan.name,plan.months,plan.connections,country,amount);
    }
    const queued=await queueMail(db,'invoice-issued:'+id,target.email,'StreamHarbor TV: Your invoice is ready',
      ['Hi '+target.name+',','Your invoice is ready. No payment has been recorded.',
        'Invoice reference: '+id,'Pass: '+plan.name+' ('+plan.months+' month(s))','Amount due: EUR '+(amount/100).toFixed(2),
        message.trim(),new URL('/account#invoices',base).href].filter(Boolean).join('\n'));
    requireOk(queued.changes,409,'This invoice was already queued. Check its email history or use Prepare email to follow up.');
    return {id,queued:true};
  }
  async function remove(id,reference) {
    const target=await customer(id);
    requireOk(typeof reference==='string' && reference.trim().toUpperCase()===target.reference,400,'Type the exact customer ID to delete this account.');
    await db.prepare('INSERT INTO archived_customers(user_id) VALUES (?)').run(id);
    await db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    await db.prepare('DELETE FROM auth_challenges WHERE user_id=? OR email=?').run(id,target.email);
    await db.prepare('DELETE FROM customer_reviews WHERE user_id=?').run(id);
    await db.prepare('DELETE FROM customer_notes WHERE user_id=?').run(id);
    await db.prepare('DELETE FROM private_access_details WHERE user_id=?').run(id);
    await db.prepare('DELETE FROM trials WHERE user_id=?').run(id);
    await db.prepare('DELETE FROM messages WHERE user_id=?').run(id);
    const subject='user:'+id;
    await db.prepare('DELETE FROM chat_reads WHERE subject IN (?,?)').run(subject,'staff:'+subject);
    await db.prepare('DELETE FROM chat_typing WHERE subject IN (?,?)').run('visitor:'+subject,'staff:'+subject);
    await db.prepare('DELETE FROM chat_handoffs WHERE subject=?').run(subject);
    await db.prepare('DELETE FROM mail WHERE recipient=?').run(target.email);
    await db.prepare("UPDATE invoice_requests SET status='closed',staff_note='' WHERE user_id=?").run(id);
    await db.prepare('UPDATE orders SET access_url=NULL,setup_note=NULL WHERE user_id=?').run(id);
    await db.prepare("UPDATE users SET name='Deleted customer',email=?,password=NULL,google_id=NULL WHERE id=?").run('deleted-'+id+'@example.invalid',id);
    return {ok:true};
  }
  return {secureDelivery:Boolean(vault),deliveryState,deliveryInput,customer,saveDetails,reveal,saveNotes,issueInvoice,remove};
}
