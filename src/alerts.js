import { queueMail } from './services.js';

// Owner inbox alerts. Chat is the only inbound channel visitors can write to,
// so every alert is keyed per conversation and per UTC day: a visitor who
// sends thirty messages gets exactly one email, and a returning conversation
// gets a fresh one tomorrow. Keeps SMTP_DAILY_LIMIT (90 by default) safe.
const brand='StreamHarbor TV';
const recipientLife=5*60*1000;
const addressPattern=/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
// Control characters would break the plain-text body and the HTML template.
const unsafe=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
// UTC day, not local: server timezone changes must not open a second slot.
const alertDay=()=>new Date().toISOString().slice(0,10);

export function createOwnerAlerts(db,base,env={}) {
  const inbox=new URL('/tv/admin',base).href;
  const readSupport=db.prepare("SELECT value FROM store_settings WHERE key='supportEmail'");
  const readOwner=db.prepare("SELECT email FROM users WHERE role='owner' ORDER BY created_at LIMIT 1");
  let cache={value:'',at:0};
  const clean=(value,max)=>String(value??'').replace(unsafe,' ').replace(/\s+/g,' ').trim().slice(0,max);

  async function recipient() {
    if(Date.now()-cache.at<recipientLife) return cache.value;
    let value=clean(env.OWNER_EMAIL,254).toLowerCase();
    if(!addressPattern.test(value)) {
      try { value=clean((await readSupport.get())?.value,254).toLowerCase(); } catch { value=''; }
    }
    if(!addressPattern.test(value)) {
      try { value=clean((await readOwner.get())?.email,254).toLowerCase(); } catch { value=''; }
    }
    cache={value:addressPattern.test(value)?value:'',at:Date.now()};
    return cache.value;
  }

  return {
    recipient,
    inbox,
    async chat({subject,sender,email,text,handoff=false}) {
      const to=await recipient();
      if(!to) return {queued:false,reason:'no-recipient'};
      const key='chat-alert:'+clean(subject,80)+':'+alertDay();
      const who=clean(sender,60)||'Guest';
      const lines=[
        handoff?'A visitor asked to speak to a human agent.':'A visitor sent a new chat message.',
        'From: '+who+(email?' <'+clean(email,120)+'>':''),
        '',
        clean(text,700),
        '',
        'Open the admin inbox: '+inbox,
      ];
      const result=await queueMail(db,key,to,brand+': '+(handoff?'Chat handoff requested':'New chat message from '+who),
        lines.join('\n'));
      return {queued:Boolean(result.changes),reason:result.changes?'queued':'throttled'};
    },
  };
}
