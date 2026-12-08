import { api, safe, toMoney } from './i18n.js';

const result='<p class="status-text" role="status"></p>';
const notice=(message)=>'<p class="notice">'+safe(message)+'</p>';
const ref=(value)=>'<code dir="ltr">'+safe(value)+'</code>';
const button=(label,attributes='',primary=false)=>'<button class="button button-small'+(primary?'':' button-outline')
  +'" type="button" '+attributes+'>'+safe(label)+'</button>';
const utc=(value)=>value?safe(value.replace('T',' ').slice(0,16)+' UTC'):'—';
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const selectOptions=(items)=>items.map(([value,name])=>'<option value="'+safe(value)+'">'+safe(name)+'</option>').join('');
const sections=[['overview','Overview'],['access','Billing & access'],['mail','Email history'],['notes','Private notes']];

export function privateLoginInput(configured) {
  return '<label>Private streaming login details (optional)<textarea name="details" maxlength="1500" rows="4" autocomplete="off" spellcheck="false"'
    +(configured?'':' disabled')+'></textarea></label><p class="muted">'
    +(configured?'Enter the player’s server, username or password here. Only the signed-in customer can reveal it. Never put these details in email or chat.'
      :'Set ACCESS_DETAILS_KEY in the hosting environment to enable encrypted login delivery. You can still publish non-secret setup instructions.')+'</p>';
}

export function customerDialogs() {
  return '<dialog id="admin-account-dialog" class="console-dialog customer-workspace-dialog" aria-labelledby="admin-account-heading">'
    +'<section class="panel stack customer-dialog-shell"><header class="customer-dialog-header"><h2 id="admin-account-heading">Account details</h2>'
    +button('Close','id="close-admin-account" autofocus')+'</header><p id="customer-workspace-result" class="status-text" role="status"></p>'
    +'<div id="admin-account-body" class="stack"></div></section></dialog>'
    +'<dialog id="admin-email-dialog" class="console-dialog customer-email-dialog" aria-labelledby="admin-email-heading">'
    +'<form id="admin-email-form" class="panel stack"><header class="customer-dialog-header"><h2 id="admin-email-heading">Prepare customer email</h2>'
    +button('Close','id="close-admin-email" autofocus')+'</header><p id="admin-email-target" class="muted"></p>'
    +'<label>Email type<select id="admin-email-option" class="control" name="key" required></select></label>'
    +'<label>Subject<input id="admin-email-subject" name="subject" maxlength="160" autocomplete="off" required></label>'
    +'<label>Message<textarea id="admin-email-body" name="body" rows="9" maxlength="4000" required></textarea></label>'
    +'<p class="muted">The verified recipient and secure site link are locked. Do not enter passwords, codes or links.</p>'
    +'<p class="customer-email-action"><strong>Included link:</strong> <span id="admin-email-action"></span></p>'+result
    +'<div class="portal-links">'+button('Reset to template','id="reset-customer-email"')
    +'<button class="button" type="submit" disabled>Queue email</button></div></form></dialog>';
}

function countries(state) {
  return '<label>Country<select name="country" class="control" required><option value="">Choose country</option>'
    +selectOptions(state.regions.map(code=>[code,countryNames.of(code)]))+'</select></label>';
}
function invoiceIssue(state) {
  if(!state.plans.length || !state.emailConfigured) return notice(!state.emailConfigured
    ?'Configure SMTP before sending an invoice.':'Enable a plan before creating an invoice.');
  return '<details class="customer-disclosure"><summary>Create and email invoice</summary>'
    +'<form class="stack" data-customer-operation="invoice"><div class="customer-record-grid"><label>Pass<select name="planId" class="control" required>'
    +'<option value="">Select a plan</option>'+state.plans.map(plan=>'<option value="'+safe(plan.id)+'" data-amount="'+safe((plan.amount/100).toFixed(2))+'">'
      +safe(plan.name)+' · '+safe(plan.months)+' mo</option>').join('')+'</select></label>'
    +countries(state)+'<label>Quoted price (EUR)<input name="amount" type="number" min="1" max="1000" step="0.01" inputmode="decimal" required></label></div>'
    +'<label>Message for customer (optional)<textarea name="message" maxlength="1000" rows="3"></textarea></label>'
    +'<p class="muted">Makes an unpaid invoice and queues its email. It does not charge the customer or record payment.</p>'
    +result+'<button class="button" type="submit">Send invoice</button></form></details>';
}
function trialCard(state,status) {
  const item=state.trial;
  const summary=item?'<div class="order-head"><strong>'+safe(item.plan_name || item.device)+'</strong>'+status(item.status)+'</div>'
    +'<p class="muted">'+safe(countryNames.of(item.country))+(item.expires_at?' · Ends '+utc(item.expires_at):'')+'</p>':notice('No trial requested.');
  const canActivate=!item || item.status==='pending';
  return '<section class="customer-card stack"><h4>Free trial</h4>'+summary+(canActivate
    ?'<details class="customer-disclosure"><summary>Activate trial for '+safe(state.trialHours)+' hours</summary>'
      +'<form class="stack" data-customer-operation="trial">'
      +(!item?'<div class="customer-record-grid">'+countries(state)+'<label>Device<select name="device" class="control" required>'
        +'<option value="">Choose device</option>'+selectOptions(state.trialDevices.map(name=>[name,name]))+'</select></label></div>':'')
      +'<label>Non-secret setup instructions<textarea name="note" maxlength="1500" rows="3"></textarea></label>'
      +privateLoginInput(state.privateAccessConfigured)+result
      +'<button class="button" type="submit">Activate trial</button></form></details>':'')+'</section>';
}
function orderCard(order,state,status) {
  return '<article class="customer-card stack"><div class="order-head"><strong>'+safe(order.plan_name)+'</strong>'+status(order.status)+'</div>'
    +'<p>'+ref(order.reference)+' · '+safe(toMoney(order.amount))+'</p>'
    +(order.expires_at?'<p class="muted">Ends '+utc(order.expires_at)+'</p>':'')
    +(order.status==='paid'?'<details class="customer-disclosure"><summary>Activate and deliver pass</summary>'
      +'<form class="stack" data-customer-operation="activate"><input type="hidden" name="id" value="'+safe(order.id)+'">'
      +'<label>Non-secret HTTPS setup link (optional)<input name="access" type="url" maxlength="500"></label>'
      +'<label>Non-secret setup instructions<textarea name="note" maxlength="1000" rows="3"></textarea></label>'
      +privateLoginInput(state.privateAccessConfigured)+result
      +'<button class="button" type="submit">Activate and deliver</button></form></details>':'')+'</article>';
}
function invoiceCard(invoice,status) {
  return '<article class="customer-card stack"><div class="order-head"><strong>'+safe(invoice.plan_name)+'</strong>'
    +status(invoice.order_reference?'recorded':invoice.status,invoice.order_reference?'Payment recorded':undefined)+'</div>'
    +'<p>'+ref(invoice.id)+' · '+safe(toMoney(invoice.amount))+'</p>'
    +(invoice.order_reference?'<p class="muted">Order '+ref(invoice.order_reference)+'</p>'
      :invoice.status==='closed'?'':button('Record offline payment','data-customer-payment="'+safe(invoice.id)+'"'))+'</article>';
}
function accessPane(state,status) {
  return (state.account.role==='customer'?invoiceIssue(state)+trialCard(state,status):'')
    +'<section class="stack"><h4>Orders</h4>'
    +(state.orders.length?state.orders.map(order=>orderCard(order,state,status)).join(''):notice('No orders.'))+'</section>'
    +'<section class="stack"><h4>Invoices</h4>'
    +(state.invoices.length?state.invoices.map(invoice=>invoiceCard(invoice,status)).join(''):notice('No invoices.'))+'</section>';
}
function notesPane(state) {
  if(state.account.role!=='customer') return notice('Private notes are only available for customer accounts.');
  return '<form class="customer-card stack" data-customer-operation="notes"><h4>Private customer notes</h4>'
    +'<p class="muted">Owner-only. Record agreed price, subscription dates or support notes. This never goes to the customer or changes billing records.</p>'
    +'<label>Notes<textarea name="note" maxlength="4000" rows="6">'+safe(state.notes?.note)+'</textarea></label>'
    +(state.notes?'<p class="muted">Last saved '+utc(state.notes.updated_at)+'</p>':'')
    +result+'<button class="button" type="submit">Save private notes</button></form>'
    +'<details class="customer-disclosure customer-danger"><summary>Delete customer account</summary>'
    +'<form class="stack" data-customer-operation="delete"><p>Revokes website access, deletes private details and personal account data, and anonymizes retained billing records. '
    +'Revoke any external streaming credentials separately.</p><label>Type '+ref(state.account.reference)+' to confirm'
    +'<input name="reference" autocomplete="off" maxlength="23" required></label>'+result
    +'<button class="button button-outline customer-delete" type="submit">Permanently delete account</button></form></details>';
}
function mailPane(state,status) {
  return '<p class="muted">Recent service emails to <strong>'+safe(state.account.email)+'</strong>. Sent means accepted by SMTP, not necessarily delivered to the inbox. Security codes are not displayed.</p>'
    +(state.mail.length?state.mail.map(mail=>'<article class="customer-card stack"><div class="order-head"><strong>'
      +safe(mail.subject)+'</strong>'+status(mail.status)+'</div><p class="muted">'+utc(mail.created_at)
      +' · '+safe(mail.attempts)+' attempts</p></article>').join(''):notice('No service emails have been queued.'));
}
function overviewPane(state,status) {
  const a=state.account;
  return '<div class="customer-record-grid customer-metrics">'
    +'<div class="customer-card"><strong>'+safe(a.active_passes)+'</strong><span>Active passes</span></div>'
    +'<div class="customer-card"><strong>'+safe(a.awaiting_passes)+'</strong><span>Awaiting setup</span></div>'
    +'<div class="customer-card"><strong>'+safe(state.chatRecords)+'</strong><span>Chat messages</span></div></div>'
    +'<section class="customer-card stack"><div class="order-head"><h4>Trial status</h4>'
    +(state.trial?status(state.trial.status):'')+'</div><p class="muted">'
    +(state.trial?.expires_at?'Ends '+utc(state.trial.expires_at):state.trial?'Check Billing & access for details.':'No trial requested.')
    +'</p></section>';
}

export function mountCustomerDialogs(root,{status,openChat,onRemoved}) {
  const find=(selector)=>root.querySelector(selector);
  const details=find('#admin-account-dialog'), email=find('#admin-email-dialog');
  if(!details || !email) return null;
  const box=find('#admin-account-body'), workspaceResult=find('#customer-workspace-result');
  const form=find('#admin-email-form'), send=form.querySelector('[type="submit"]');
  const select=find('#admin-email-option'), target=find('#admin-email-target'), subject=find('#admin-email-subject');
  const message=find('#admin-email-body'), action=find('#admin-email-action'), editReset=find('#reset-customer-email');
  let state=null, section='overview', detailVersion=0, emailVersion=0, options=[], recipient=null, lastQueued='', sending=false, refreshHistory=false;
  const showStatus=(node,text,ok=false)=>{node.textContent=text;node.classList.toggle('success',ok);};
  const formStatus=(element,text,ok)=>showStatus(element.querySelector('[role="status"]'),text,ok);
  function renderDetails() {
    const a=state.account, actions=a.role==='customer'?'<div class="portal-links">'
      +button('Chat with customer','data-workspace-chat',true)+button('Prepare email','data-workspace-email')+'</div>':'';
    const content={overview:overviewPane,access:accessPane,mail:mailPane,notes:notesPane};
    box.innerHTML='<section class="customer-identity stack"><div><h3>'+safe(a.name)+'</h3><p>'+safe(a.email)
      +'</p><p class="muted">'+ref(a.reference)+' · '+safe(a.role)+' · Joined '+utc(a.created_at)+'</p></div>'+actions+'</section>'
      +'<nav class="portal-tabs customer-detail-tabs" aria-label="Customer workspace sections">'
      +sections.map(([key,name])=>button(name,'data-workspace-tab="'+key+'" aria-pressed="'+(section===key)+'"')).join('')
      +'</nav><div class="stack customer-detail-content">'+content[section](state,status)+'</div>';
  }
  async function loadDetails(id) {
    const version=++detailVersion;
    try {
      const data=await api('/api/admin/account?user='+encodeURIComponent(id));
      if(version!==detailVersion || !details.open || !details.isConnected) return false;
      state=data;renderDetails();return true;
    } catch(error) {
      if(version===detailVersion && details.open) {
        if(state) showStatus(workspaceResult,error.message);
        else box.innerHTML=notice(error.message);
      }
      return false;
    }
  }
  async function openDetails(id) {
    section='overview';state=null;box.innerHTML=notice('Loading account…');showStatus(workspaceResult,'');
    if(!details.open) details.showModal();
    await loadDetails(id);
  }
  function emailSelection(reset=false) {
    const choice=options.find(item=>item.key===select.value);
    if(reset) {
      subject.value=choice?.subject || '';
      message.value=choice?.editableBody || '';
      action.textContent=choice?.actionUrl || '—';
    }
    select.disabled=sending || !options.length;
    subject.disabled=message.disabled=editReset.disabled=sending || !choice;
    send.disabled=sending || !choice || choice.key===lastQueued;
  }
  async function openEmail(id,context='',kind='') {
    const version=++emailVersion;
    options=[];recipient=null;lastQueued='';sending=false;refreshHistory=false;select.replaceChildren();
    target.textContent='Loading available email templates…';formStatus(form,'');emailSelection(true);
    if(!email.open) email.showModal();
    try {
      const data=await api('/api/admin/mail/customer?user='+encodeURIComponent(id));
      if(version!==emailVersion || !email.open || !email.isConnected) return;
      recipient=data.customer;options=data.options;
      target.textContent='To: '+recipient.email+' · '+recipient.name;
      select.replaceChildren(...options.map(item=>new Option(item.label,item.key)));
      const relevant=options.find(item=>context && item.key.endsWith(':'+context)
        && (kind==='trial'?item.key.startsWith('trial-'):!item.key.startsWith('trial-') && !item.key.startsWith('welcome:')));
      if(relevant) select.value=relevant.key;
      emailSelection(true);
    } catch(error) {
      if(version===emailVersion && email.open) {target.textContent='Could not prepare email.';formStatus(form,error.message);}
    }
  }
  select.onchange=()=>{formStatus(form,'');emailSelection(true);};
  editReset.onclick=()=>{formStatus(form,'');emailSelection(true);};
  form.onsubmit=async(event)=>{
    event.preventDefault();
    if(!recipient || send.disabled) return;
    const version=emailVersion, draft={userId:recipient.id,key:select.value,subject:subject.value,body:message.value};
    sending=true;emailSelection();formStatus(form,'Queueing email…');
    try {
      await api('/api/admin/mail/customer',draft);
      if(version!==emailVersion) return;
      lastQueued=draft.key;refreshHistory=true;
      formStatus(form,'Email queued. Check Email history for SMTP status.',true);
    } catch(error) { if(version===emailVersion) formStatus(form,error.message); }
    finally { if(version===emailVersion) {sending=false;emailSelection();} }
  };
  find('#close-admin-account').onclick=()=>details.close();
  find('#close-admin-email').onclick=()=>email.close();
  details.addEventListener('close',()=>{if(!details.open) {++detailVersion;state=null;box.replaceChildren();}});
  email.addEventListener('close',()=>{
    ++emailVersion;subject.value='';message.value='';
    if(refreshHistory && details.open && state) loadDetails(state.account.id);
  });
  for(const opener of root.querySelectorAll('[data-customer-email]')) opener.onclick=()=>
    openEmail(opener.dataset.customerEmail,opener.dataset.emailContext,opener.dataset.emailKind);
  for(const opener of root.querySelectorAll('[data-account-detail]')) opener.onclick=()=>openDetails(opener.dataset.accountDetail);
  box.addEventListener('click',async event=>{
    const opener=event.target.closest?.('button');
    if(!opener || !state) return;
    if(opener.hasAttribute('data-workspace-chat')) {
      await openChat(state.account);
      return;
    }
    if(opener.hasAttribute('data-workspace-email')) {await openEmail(state.account.id);return;}
    if(opener.dataset.workspaceTab) {
      section=opener.dataset.workspaceTab;renderDetails();
      box.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      return;
    }
    const invoice=state.invoices.find(item=>item.id===opener.dataset.customerPayment && !item.order_reference && item.status!=='closed');
    if(!invoice || !confirm('Confirm you already received '+toMoney(invoice.amount)+' outside the website. This creates a paid order.')) return;
    const id=state.account.id;
    opener.disabled=true;
    try {
      await api('/api/admin/invoice/paid',{id:invoice.id,received:true});
      if(state?.account.id===id && await loadDetails(id)) showStatus(workspaceResult,'Payment recorded. The pass can now be activated.',true);
    } catch(error) { if(state?.account.id===id) showStatus(workspaceResult,error.message); }
    finally { opener.disabled=false; }
  });
  box.addEventListener('change',event=>{
    const selector=event.target;
    if(selector.name==='planId' && selector.form?.dataset.customerOperation==='invoice') {
      selector.form.elements.amount.value=selector.selectedOptions[0]?.dataset.amount || '';
    }
  });
  box.addEventListener('submit',async event=>{
    const actionForm=event.target, operation=actionForm.dataset.customerOperation;
    if(!operation || !state) return;
    event.preventDefault();
    const submit=event.submitter || actionForm.querySelector('[type="submit"]');
    if(submit.disabled) return;
    const id=state.account.id, values=Object.fromEntries(new FormData(actionForm));
    if(operation==='delete' && values.reference.trim().toUpperCase()!==state.account.reference) {
      formStatus(actionForm,'Type the exact customer ID.');return;
    }
    const jobs={
      notes:()=>api('/api/admin/account/notes',{userId:id,note:values.note}),
      invoice:()=>api('/api/admin/account/invoice',{...values,userId:id,amount:Math.round(Number(values.amount)*100)}),
      trial:()=>api('/api/admin/trial',{...values,id,action:'active',create:!state.trial}),
      activate:()=>api('/api/admin/activate',values),
      delete:()=>api('/api/admin/account/delete',{userId:id,reference:values.reference}),
    };
    submit.disabled=true;showStatus(workspaceResult,'');formStatus(actionForm,'Saving…');
    try {
      const reply=await jobs[operation]();
      if(operation==='delete') {await onRemoved();return;}
      if(state?.account.id!==id || !details.isConnected) return;
      if(actionForm.elements.details) actionForm.elements.details.value='';
      if(await loadDetails(id)) showStatus(workspaceResult,({
        notes:'Private notes saved.',invoice:'Invoice '+reply.id+' created and email queued.',
        trial:'Trial activated. The customer can sign in to see setup.',
        activate:'Pass activated and delivered to the customer account.',
      })[operation],true);
    } catch(error) {
      if(actionForm.isConnected) formStatus(actionForm,error.message);
      else if(details.isConnected) showStatus(workspaceResult,error.message);
    } finally { submit.disabled=false; }
  });
  return {openDetails};
}
