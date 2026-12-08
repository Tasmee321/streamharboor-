import { createHash, randomUUID } from 'node:crypto';
import { queueMail } from './services.js';
import { archivedEmail, hasWebAddress, looksPrivate } from './customer-operations.js';
import { customerMailAction } from './mail-templates.js';

const brand='StreamHarbor TV';
const dayMs=86_400_000;
const resendCooldown=600_000;
const scheduleLimit=24;

export const notificationEvents=Object.freeze([
  {id:'welcome',label:'Welcome email',when:'An account is created.'},
  {id:'invoice',label:'Invoice request',when:'A customer requests an invoice.'},
  {id:'receipt',label:'Payment received / order confirmed',when:'Payment is confirmed.'},
  {id:'active',label:'Order delivered',when:'A paid pass is activated and secure setup is ready.'},
  {id:'failed',label:'Payment did not complete',when:'A payment attempt fails.'},
  {id:'refund',label:'Refund confirmation',when:'An order is refunded.'},
  {id:'trial-request',label:'Trial request received',when:'A customer requests a trial.'},
  {id:'trial-start',label:'Trial start',when:'Staff approve and activate the trial.'},
  {id:'trial-declined',label:'Trial declined',when:'Staff decline a trial request.'},
  {id:'trial-end',label:'Trial end',when:'An active trial reaches its end time.'},
  {id:'expiry',label:'Pass renewal reminder',when:'Before an active pass expires. No automatic charge.'},
].map(Object.freeze));

const ids=new Set(notificationEvents.map(event=>event.id));
const object=(value)=>Boolean(value && typeof value==='object' && !Array.isArray(value));
const validDays=(value)=>Number.isInteger(value) && value>=1 && value<=30;
const stamp=(ms)=>new Date(ms).toISOString();
const sqlTime=(ms)=>stamp(ms).slice(0,19).replace('T',' ');
const dateLabel=(ms)=>stamp(ms).slice(0,16).replace('T',' ')+' UTC';
const eligibleModes="('stripe','support-invoice')";
const notice=(id,entity,label,title,lines)=>({key:id+':'+entity,label,subject:brand+': '+title,body:lines.join('\n')});
const price=(amount)=>'EUR '+(amount/100).toFixed(2);
const defaultEnabled=()=>Object.fromEntries(notificationEvents.map(({id})=>[id,true]));

function readSettings(value) {
  let parsed;
  try { parsed=JSON.parse(value); } catch {}
  const enabled=defaultEnabled();
  if(object(parsed?.enabled)) for(const id of ids) if(typeof parsed.enabled[id]==='boolean') enabled[id]=parsed.enabled[id];
  return {renewalDays:validDays(parsed?.renewalDays)?parsed.renewalDays:3,enabled};
}

export function createNotifications(db,base,requireOk) {
  const accountUrl=new URL('/account#orders',base).href;
  const trialUrl=new URL('/trial',base).href;
  const plansUrl=new URL('/plans',base).href;
  const getSettings=db.prepare("SELECT value FROM store_settings WHERE key='notifications'");
  const putSettings=db.prepare("INSERT INTO store_settings(key,value) VALUES ('notifications',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  const settings=async()=>readSettings((await getSettings.get())?.value);

  async function customer(id,now=Date.now()) {
    requireOk(typeof id==='string' && id.length>0 && id.length<=128,400,'Choose a customer account.');
    const profile=await db.prepare(`SELECT u.id,u.name,u.email,r.reference FROM users u JOIN customer_references r ON r.user_id=u.id
      WHERE u.id=? AND u.role='customer' AND NOT EXISTS(SELECT 1 FROM archived_customers a WHERE a.user_id=u.id)`).get(id);
    requireOk(profile,404,'Customer account not found.');
    const [orders,trial,invoices]=await Promise.all([
      db.prepare(`SELECT o.id,o.plan_name,o.amount,o.status,o.expires_at,r.reference FROM orders o
        JOIN order_references r ON r.order_id=o.id WHERE o.user_id=? AND o.mode IN `+eligibleModes+`
        ORDER BY o.created_at DESC,o.id DESC LIMIT 40`).all(id),
      db.prepare(`SELECT t.status,t.device,t.expires_at,p.plan_name FROM trials t
        LEFT JOIN trial_plans p ON p.user_id=t.user_id WHERE t.user_id=?`).get(id),
      db.prepare(`SELECT i.id,i.plan_name,i.amount,i.status FROM invoice_requests i
        WHERE i.user_id=? AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.mode='support-invoice' AND o.payment_ref=i.id)
        ORDER BY i.created_at DESC,i.id DESC LIMIT 20`).all(id),
    ]);
    const options=[notice('welcome',id,'Welcome email','Welcome aboard',[
      'Hi '+profile.name+',','Your StreamHarbor TV account is ready. Browse passes, check supported devices and manage your orders.',
      'Customer ID: '+profile.reference,new URL('/account',base).href,
    ])];
    for(const order of orders) {
      const {reference,status}=order;
      const lines=['Order reference: '+reference,'Pass: '+order.plan_name];
      const expires=Date.parse(order.expires_at);
      if(status==='paid' || status==='active') {
        const receipt=new URL('/order-confirmation',base);
        receipt.searchParams.set('order',reference);
        options.push(notice('receipt',order.id,'Payment received / order confirmed · '+reference,'Your order is confirmed',
          [...lines,'Amount paid: '+price(order.amount),'We recorded payment for this order.',receipt.href]));
      }
      if(status==='active' && Number.isFinite(expires)) {
        if(expires>now) {
          options.push(notice('active',order.id,'Order delivered · '+reference,'Your order is delivered',
            [...lines,'Access ends '+dateLabel(expires)+'. Sign in to view your private login details or setup instructions.',
              new URL('/account#order-'+reference,base).href]));
          options.push(notice('expiry',order.id,'Renewal reminder · '+reference,'Renew your pass',
            [...lines,'Your pass ends '+dateLabel(expires)+'. You can choose a new pass to continue. Nothing is charged automatically.',plansUrl]));
        } else {
          options.push(notice('pass-ended',order.id,'Pass ended · '+reference,'Your pass has ended',
            [...lines,'Your pass ended '+dateLabel(expires)+'. Choose a new pass if you’d like to continue.',plansUrl]));
        }
      } else if(status==='pending') {
        options.push(notice('order-pending',order.id,'Payment pending · '+reference,'Your order is awaiting payment',
          [...lines,'We have not recorded a payment for this order.',accountUrl]));
      } else if(status==='refunded') {
        options.push(notice('refund',order.id,'Refund confirmation · '+reference,'Your order was refunded',
          [...lines,'We recorded a refund for this order.',accountUrl]));
      } else if(status==='failed') {
        options.push(notice('failed',order.id,'Payment did not complete · '+reference,'Your payment did not complete',
          [...lines,'We could not record a completed payment for this order.',accountUrl]));
      }
    }
    if(trial) {
      const detail=[trial.plan_name?'Trial pass: '+trial.plan_name:'Free trial','Device: '+trial.device];
      const expires=Date.parse(trial.expires_at);
      if(trial.status==='pending') options.push(notice('trial-request',id,'Trial request received','We received your trial request',
        [...detail,'Your request is awaiting review.',trialUrl]));
      if(trial.status==='declined') options.push(notice('trial-declined',id,'Trial declined','Your trial request was not approved',
        [...detail,'Sign in to view the status of your request.',trialUrl]));
      if(trial.status==='active' && Number.isFinite(expires)) {
        options.push(expires>now
          ?notice('trial-start',id,'Trial active','Your trial has started',[...detail,'Your trial ends '+dateLabel(expires)+'. Sign in to view your private login details or setup instructions.',trialUrl])
          :notice('trial-end',id,'Trial end','Your trial has ended',[...detail,'Your trial ended '+dateLabel(expires)+'. Choose a pass if you’d like to continue.',trialUrl,plansUrl]));
      }
    }
    for(const invoice of invoices) {
      const state=({requested:'Received',contacted:'Support is following up',closed:'Closed'})[invoice.status];
      if(state) options.push(notice('invoice',invoice.id,'Invoice update · '+invoice.id,'Your invoice request',
        ['Invoice reference: '+invoice.id,'Pass: '+invoice.plan_name,'Quoted total: '+price(invoice.amount),'Invoice request status: '+state+'.',
          'This is not a payment confirmation.',new URL('/account#invoices',base).href]));
      if(invoice.status==='requested' || invoice.status==='contacted') options.push(notice('invoice-pending',invoice.id,
        'Payment pending · '+invoice.id,'Your invoice is awaiting payment',
        ['Invoice reference: '+invoice.id,'Pass: '+invoice.plan_name,'Amount due: '+price(invoice.amount),
          'No payment has been recorded. If you already paid, contact support with this reference.',new URL('/account#invoices',base).href]));
    }
    return {customer:profile,options:options.map(item=>({...item,
      editableBody:item.body.split('\n').filter(line=>!/^https?:\/\//i.test(line.trim())).join('\n'),
      actionUrl:customerMailAction(base,item.key.split(':',1)[0],item.body).href,
    }))};
  }

  return {
    settings,
    async save(input) {
      requireOk(object(input)
        && (input.renewalDays===undefined || validDays(input.renewalDays))
        && (input.enabled===undefined || object(input.enabled) && Object.entries(input.enabled).every(([id,value])=>ids.has(id) && typeof value==='boolean'))
        && (input.renewalDays!==undefined || input.enabled!==undefined),400,'Choose 1–30 days and valid notification settings.');
      const previous=await settings();
      const value={renewalDays:input.renewalDays ?? previous.renewalDays,enabled:{...previous.enabled,...input.enabled}};
      await putSettings.run(JSON.stringify(value));
      return value;
    },
    async automatic(key,to,subject,body) {
      if(archivedEmail(to)) return false;
      const prefix=key.split(':',1)[0];
      const id=prefix==='trial-decision'
        ?(/trial (?:is ready|has started)/i.test(subject)?'trial-start':'trial-declined')
        :prefix;
      if(!ids.has(id) || !(await settings()).enabled[id]) return false;
      await queueMail(db,key,to,subject,body);
      return true;
    },
    async schedule(now=Date.now()) {
      const {enabled,renewalDays}=await settings();
      const current=stamp(now);
      const [renewal,trial]=await Promise.all([
        enabled.expiry && db.prepare(`INSERT OR IGNORE INTO mail(message_key,recipient,subject,body)
          SELECT 'expiry:' || o.id,u.email,?,
            'Order reference: ' || r.reference || char(10) || 'Pass: ' || o.plan_name || char(10) ||
            'Your pass ends ' || substr(o.expires_at,1,10) || ' ' || substr(o.expires_at,12,5) || ' UTC.' || char(10) ||
            'Choose a new pass if you want to continue. Nothing is charged automatically.' || char(10) || ?
          FROM orders o JOIN users u ON u.id=o.user_id JOIN order_references r ON r.order_id=o.id
          WHERE o.mode IN `+eligibleModes+` AND o.status='active' AND o.expires_at>? AND o.expires_at<=?
            AND NOT EXISTS (SELECT 1 FROM archived_customers a WHERE a.user_id=o.user_id)
            AND NOT EXISTS (SELECT 1 FROM mail WHERE message_key='expiry:' || o.id)
          ORDER BY o.expires_at,o.id LIMIT ?`).run(brand+': Your pass expires soon',plansUrl,current,stamp(now+renewalDays*dayMs),scheduleLimit),
        enabled['trial-end'] && db.prepare(`INSERT OR IGNORE INTO mail(message_key,recipient,subject,body)
          SELECT 'trial-end:' || t.user_id,u.email,?,
            'Your free trial ended ' || substr(t.expires_at,1,10) || ' ' || substr(t.expires_at,12,5) || ' UTC.' || char(10) ||
            'If you want to continue watching, you can choose a pass. No payment has been taken.' || char(10) || ?
          FROM trials t JOIN users u ON u.id=t.user_id WHERE t.status='active' AND t.expires_at>? AND t.expires_at<=?
            AND NOT EXISTS (SELECT 1 FROM archived_customers a WHERE a.user_id=t.user_id)
            AND NOT EXISTS (SELECT 1 FROM mail WHERE message_key='trial-end:' || t.user_id)
          ORDER BY t.expires_at,t.user_id LIMIT ?`).run(brand+': Your trial has ended',plansUrl,stamp(now-dayMs),current,scheduleLimit),
      ]);
      return {renewals:renewal?.changes || 0,trials:trial?.changes || 0};
    },
    customer,
    async manual(id,key,now=Date.now(),edits={}) {
      requireOk(typeof key==='string' && key.length<=160,400,'Choose a notification to send.');
      const {customer:profile,options}=await customer(id,now);
      const selected=options.find(option=>option.key===key);
      requireOk(selected,409,'That notification is no longer available for this account. Reload the email choices.');
      const {subject:editedSubject,body:editedBody}=edits;
      requireOk(editedSubject===undefined || typeof editedSubject==='string' && editedSubject.trim() && editedSubject.length<=160 &&
        !/[\x00-\x1f\x7f\u2028\u2029]/.test(editedSubject) && !looksPrivate(editedSubject) && !hasWebAddress(editedSubject),400,'Write a one-line subject up to 160 characters.');
      requireOk(editedBody===undefined || typeof editedBody==='string' && editedBody.trim() && editedBody.length<=4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(editedBody) && !looksPrivate(editedBody) && !hasWebAddress(editedBody),
        400,'Write a plain-text message up to 4,000 characters. Do not include passwords, codes or links.');
      const subject=editedSubject?.trim() || selected.subject;
      const body=editedBody===undefined?selected.body:editedBody.trim()+'\n\n'+selected.actionUrl;
      const type=key.split(':',1)[0];
      const scope=createHash('sha256').update(id).update('\0').update(key).digest('hex');
      const prefix=type+':manual:'+scope+':';
      const previous=type==='trial-start' || type==='trial-declined'?'trial-decision:'+id:key;
      const result=await db.prepare(`INSERT OR IGNORE INTO mail(message_key,recipient,subject,body,created_at)
        SELECT ?,?,?,?,? WHERE NOT EXISTS (
          SELECT 1 FROM mail WHERE (message_key IN (?,?) OR message_key GLOB ?)
            AND (status='queued' OR created_at>=?)
        )`).run(prefix+randomUUID(),profile.email,subject,body,sqlTime(now),
          key,previous,prefix+'*',sqlTime(now-resendCooldown));
      requireOk(result.changes,409,'This notification is already queued or was sent recently. Check Email Delivery before retrying.');
      return {queued:true};
    },
  };
}
