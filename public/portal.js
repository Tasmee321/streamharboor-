import { api, safe, t, translate, toMoney, currentLanguage, languagePreference, setLanguage, planName, duration, streams, preferredCountry, regionRate, estimate, setTrialHours } from './i18n.js';
import { cartPass, setCart, updateCart, renderSitePage, sitePageTitles, whatsappHref, whatsappButton } from './site-pages.js';
import { createAuthView } from './auth.js';
import { mountWhatsApp } from './whatsapp.js';
import { mountStoreMenu } from './store-menu.js';
import { deviceGuideFields, deviceGuideNote, homeScenes, storefrontCopyFields } from './storefront-content.js';
import { paymentReceiptData } from './payment-receipt.js';

const $=(selector)=>document.querySelector(selector);
const root=$('#portal'), locationPath=location.pathname, query=new URLSearchParams(location.search);
const policyKey=root.querySelector('[data-policy-page]')?.dataset.policyPage;
const publicFallback=root.querySelector('[data-public-summary]')?root.cloneNode(true):null;
const publicTitle=publicFallback || policyKey?document.title:'';
let boot, admin, activeTab='Overview', activeThread, threadTimer, messagesKey, billingLookup='';
let accountLookup='', accountFilter='all', accountPage=1, adminRenderVersion=0;
const listPages={Orders:1,Invoices:1,Trials:1};
let authMode=locationPath==='/account' && query.get('mode')==='register'?'register':'login', orderTimer;
let checkoutPlan, checkoutCoupon=sessionStorage.getItem('streamharbor-coupon') || '', priceQuote, quoteVersion=0;
let lastInvoice=null, invoiceBusy=false;
let selectedCountry=localStorage.getItem('streamharbor-country') || '';
let localQuote=null, regionRequest=0;
$('#language').value=languagePreference();
$('#language').onchange=(event)=>{setLanguage(event.target.value);if(boot || policyKey) render().catch(showFatal);};
const label=(key)=>safe(t(key));
const countryName=(code)=>new Intl.DisplayNames([currentLanguage()],{type:'region'}).of(code);
function regionOptions() {
  return boot.regions.map(code=>'<option value="'+safe(code)+'" '+(code===selectedCountry?'selected':'')+'>'+safe(countryName(code))+'</option>').join('');
}
function bindRegion(selector) {
  const select=$(selector);
  if(select) select.onchange=()=>{
    selectedCountry=select.value;localStorage.setItem('streamharbor-country',selectedCountry);loadRegionRate();paintInvoiceLink();
  };
}
async function loadRegionRate() {
  const stamp=++regionRequest;
  localQuote=null;paintRegionEstimate();
  const quote=await regionRate(selectedCountry);
  if(stamp===regionRequest) {localQuote=quote;paintRegionEstimate();}
}
function paintRegionEstimate() {
  const node=$('#checkout-estimate');
  if(node && priceQuote) {
    const converted=estimate(priceQuote.total,localQuote);
    node.hidden=!converted;node.textContent=converted?t('approxPrice')+' '+converted+' · '+t('payableEUR'):'';
  }
}
const day=(date)=>new Intl.DateTimeFormat(currentLanguage(),{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date.includes('T')?date:date.replace(' ','T')+'Z'));
const title=(name,kicker,description='')=>'<div class="portal-top"><p class="eyebrow">'+safe(kicker)
  +'</p><h1>'+safe(name)+'</h1>'+(description?'<p>'+safe(description)+'</p>':'')+'</div>';
const status=(value,caption)=>'<span class="status-pill '+(['active','sent','recorded'].includes(value)?'good'
  :['paid','pending','queued','paymentPending','requested','contacted'].includes(value)?'warn':['failed','refunded'].includes(value)?'bad':'')
  +'">'+safe(caption ?? (({ paid:'Paid · awaiting setup',active:'Active',pending:'Pending',refunded:'Refunded',failed:'Failed',expired:'Expired',sent:'Sent',queued:'Queued',declined:'Declined' })[value] || value))+'</span>';
const note=(text)=>'<p class="notice">'+safe(text)+'</p>';
const feedback=(form,message,ok=false)=>{
  const element=form.querySelector('[role="status"]');
  element.textContent=message;
  element.classList.toggle('success',ok);
};
const result='<p class="status-text" role="status"></p>';
const table=(head,body)=>'<div class="table-wrap"><table class="data-table"><thead><tr>'
  +head.map(v=>'<th scope="col">'+safe(v)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
const cells=(...fields)=>'<tr>'+fields.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
const refCode=(value)=>'<code dir="ltr">'+safe(value)+'</code>';
const refLine=(key,value)=>'<small class="muted">'+label(key)+': '+refCode(value)+'</small>';
const confirmationHref=(reference)=>'/order-confirmation?order='+encodeURIComponent(reference);
const receiptHref=(reference)=>confirmationHref(reference)+'&amp;view=receipt';
const receiptView=locationPath==='/order-confirmation' && query.get('view')==='receipt';
function copyableReference(key,value,id='') {
  return '<div class="reference-copy-row"'+(id?' id="'+id+'" hidden':'')+'>'+refLine(key,value)
    +'<button class="button button-small button-outline" type="button" data-copy-reference aria-label="'
    +safe(t('copyReferenceLabel').replace('{reference}',()=>t(key)))+'">'+label('copyReference')+'</button>'
    +'<span class="reference-copy-feedback" role="status"></span></div>';
}
root.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-copy-reference]');
  if(!button) return;
  const row=button.closest('.reference-copy-row'), code=row?.querySelector('code'), announce=row?.querySelector('[role="status"]');
  const value=code?.textContent;
  if(!value || !announce) return;
  const current=()=>button.isConnected && code.textContent===value;
  announce.textContent='';
  try {
    await navigator.clipboard.writeText(value);
    if(current()) announce.textContent=t('referenceCopied');
  } catch {
    if(!current()) return;
    const selection=window.getSelection();
    if(selection) {
      const range=document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    announce.textContent=t('referenceCopyManually');
  }
});
const accountOrderId=(order)=>'order-'+(order.reference || order.id);
const customerStateNames={
  active:'accessActive',paid:'accessAwaiting',pending:'accessReview',expired:'accessExpired',declined:'accessDeclined',
  refunded:'accessRefunded',paymentPending:'accessPaymentPending',failed:'accessFailed',
  requested:'accessInvoiceOpen',contacted:'accessInvoiceContacted',closed:'accessInvoiceClosed',recorded:'accessInvoiceRecorded',
};
const customerStatus=(state)=>status(state,Object.hasOwn(customerStateNames,state)?t(customerStateNames[state]):undefined);
const customerOrderStatus=(state)=>customerStatus(state==='pending'?'paymentPending':state);
const expiryLabel=(state)=>label(state==='expired'?'accessEndedAt':'expires');
function accessTime(value,timeZone) {
  const date=new Date(value);
  if(!value || !Number.isFinite(date.getTime())) return '';
  const localized=new Intl.DateTimeFormat(currentLanguage(),{year:'numeric',month:'short',day:'numeric',
    hour:'numeric',minute:'2-digit',timeZone,timeZoneName:'short'}).format(date);
  return '<time datetime="'+safe(value)+'">'+safe(localized)+'</time>';
}
function showFatal(error) {
  if (policyKey) return;
  if (publicFallback) {
    // Missing JS dependencies or blocked API requests must not replace the public page with an error.
    if (!root.querySelector('[data-public-summary]')) root.replaceChildren(...publicFallback.cloneNode(true).childNodes);
    document.title=publicTitle;
    return;
  }
  root.innerHTML=title('Could not open this page','STREAMHARBOR TV')+note(error.message);
}
function onSubmit(selector,action) {
  const form=$(selector);
  if (!form) return;
  form.onsubmit=async(event)=>{
    event.preventDefault();
    const button=event.submitter || form.querySelector('[type="submit"]');
    button.disabled=true;feedback(form,'');
    try { await action(new FormData(form),form); }
    catch(error) { feedback(form,error.message); }
    finally { button.disabled=false; }
  };
}
function googleUrl(nextPlan='') {
  const flow=({'/checkout':'checkout','/trial':'trial','/tv/admin':'admin'})[locationPath] || 'account';
  const query=new URLSearchParams({flow,hl:currentLanguage()});
  if(nextPlan) query.set('plan',nextPlan);
  return '/api/oauth/google?'+query;
}
const memberAuth=createAuthView();
function authFields(mode,nextPlan='') {
  return memberAuth.markup(mode,{boot,googleUrl:googleUrl(nextPlan),oauthError:query.get('oauth'),staff:locationPath==='/tv/admin'});
}
function bindAuth(mode,repaint) {
  memberAuth.bind(mode,repaint);
}
function authBox(mode=authMode) {
  authMode=mode;
  const staff=locationPath==='/tv/admin';
  const verifying=memberAuth.isVerifying(mode);
  const heading=staff?'adminSignIn':verifying?'verifyYourEmail':({register:'createAccount',reset:'resetPassword',otp:'signInWithCode'})[mode] || 'signIn';
  const intro=staff?'adminSignInIntro':({register:'registerHeading',reset:'resetHeading',otp:'oneTimeHeading'})[mode] || 'signInHeading';
  root.innerHTML='<div class="auth-layout"><aside class="auth-art"><img src="/media/city-member-v1.webp" alt="" width="760" height="900"><div>'
    +'<p class="eyebrow">STREAMHARBOR TV</p><h2>'+label(staff?'adminWorkspace':'welcomeScreen')+'</h2><p>'+label(staff?'adminSignInIntro':'authBenefits')+'</p>'
    +(!staff?'<ul class="member-benefits"><li>'+label('memberManagePass')+'</li><li>'+label('memberDeviceHelp')+'</li></ul>':'')
    +'</div></aside><section class="panel auth-panel"><div class="member-badge"><span aria-hidden="true"></span>'+label(staff?'staffAccess':'memberAccess')+'</div>'
    +title(t(heading),'',verifying?'':t(intro))+authFields(mode)+'</section></div>';
  bindAuth(mode,authBox);
}
function chooseCheckoutPlan(id) {
  return boot.plans.find(plan=>plan.id===id) || boot.plans[0];
}
function discountLine(key, value, emphasis=false) {
  return '<div'+(emphasis?' class="checkout-total"':'')+'><dt>'+label(key)+'</dt><dd>'+safe(value)+'</dd></div>';
}
function paintOrderSummary(busy=false) {
  const panel=$('#checkout-breakdown');
  if(!panel) return;
  const { total, subtotal, discount }=priceQuote;
  $('#summary-plan').textContent=planName(checkoutPlan);
  $('#summary-plan-meta').textContent=duration(checkoutPlan.months)+' · '+streams(checkoutPlan.connections);
  panel.innerHTML=discountLine('subtotal',toMoney(subtotal))
    +discountLine('discount',discount?'−'+toMoney(discount):toMoney(0))
    +discountLine('quotedTotal',toMoney(total),true);
  const clear=$('#coupon-clear');
  if(clear) clear.hidden=!checkoutCoupon;
  paintRegionEstimate();
  paintInvoiceLink(busy);
}
function checkoutInvoice() {
  return '<section class="invoice-callout stack"><div><h3>'+label('invoiceOptions')+'</h3><p class="muted">'+label(boot.whatsapp?'invoiceOptionsBoth':'invoiceOptionsChat')+'</p></div>'
    +(boot.user?'<form class="stack" id="invoice-form"><button class="button" id="invoice-request" type="submit">'+label('waRequest')+'</button>'
      +result+copyableReference('invoiceReference','','checkout-reference')
      +'<div class="invoice-channels"><a id="checkout-chat" class="button button-outline" hidden>'+label('invoiceChat')+'</a>'
      +(boot.whatsapp?'<a id="checkout-whatsapp" class="button whatsapp-button" hidden target="_blank" rel="noopener noreferrer">'+label('whatsappContinue')+'</a>':'')+'</div></form>'
      :'<a class="button" href="#checkout-account">'+label('invoiceSignIn')+'</a>')
    +'</section>';
}
const invoiceKey=()=>JSON.stringify([checkoutPlan?.id,checkoutCoupon,selectedCountry,priceQuote?.total]);
function paintInvoiceLink(busy=false) {
  const link=$('#checkout-whatsapp'), chat=$('#checkout-chat'), submit=$('#invoice-request');
  if(!submit || !checkoutPlan || !priceQuote) return;
  submit.disabled=busy || invoiceBusy || !selectedCountry;
  const existing=lastInvoice?.key===invoiceKey()?lastInvoice:null;
  const copy=$('#checkout-reference'), code=copy.querySelector('code');
  const reference=existing?.id || '';
  copy.hidden=!reference;
  if(code.textContent!==reference) {
    code.textContent=reference;
    copy.querySelector('[role="status"]').textContent='';
  }
  chat.hidden=!existing;
  if(existing) chat.href='/?chat=1&invoice='+encodeURIComponent(existing.id);
  else { chat.removeAttribute('href');feedback($('#invoice-form'),''); }
  if(!link) return;
  link.hidden=!existing;
  if(!existing) {link.removeAttribute('href');return;}
  const details=t('waDraft')+'\n'+planName(checkoutPlan)+' · '+duration(checkoutPlan.months)
    +'\n'+t('totalPrice')+': '+toMoney(priceQuote.total)
    +(selectedCountry?'\n'+t('country')+': '+countryName(selectedCountry):'')
    +'\n'+t('waRef')+': '+existing.id;
  const href=whatsappHref(existing.number,details);
  link.hidden=!href;
  if(href) link.href=href;else link.removeAttribute('href');
}
function clearCoupon(resetInput=true) {
  quoteVersion++;
  checkoutCoupon='';
  sessionStorage.removeItem('streamharbor-coupon');
  priceQuote={ subtotal:checkoutPlan.amount, discount:0, total:checkoutPlan.amount };
  if(resetInput) $('#coupon-code').value='';
  paintOrderSummary();
}
async function verifyCoupon(code, form) {
  if(!code) {clearCoupon();return;}
  const revision=++quoteVersion, id=checkoutPlan.id;
  paintOrderSummary(true);
  try {
    const totals=await api('/api/checkout/quote',{ planId:id,coupon:code });
    if(revision!==quoteVersion || !form.isConnected) return;
    priceQuote=totals;checkoutCoupon=totals.code;
    sessionStorage.setItem('streamharbor-coupon',checkoutCoupon);
    form.elements.coupon.value=checkoutCoupon;
    feedback(form,t('couponApplied')+' '+checkoutCoupon,true);
  } catch(error) {
    if(revision!==quoteVersion || !form.isConnected) return;
    clearCoupon(false);
    feedback(form,error.message);
  } finally {
    if(form.isConnected && (revision===quoteVersion || checkoutPlan.id===id)) paintOrderSummary();
  }
}
function checkout() {
  if(!boot.invoiceAssistance) {
    root.innerHTML=title(t('checkout'),'STREAMHARBOR TV')+'<section class="panel stack portal-narrow">'+note(t('invoicesPaused'))
      +'<div class="portal-links"><a class="button" href="/?chat=1">'+label('chat')+'</a>'
      +'<a class="button button-outline" href="/plans">'+label('browsePlans')+'</a></div></section>';
    return;
  }
  checkoutPlan=chooseCheckoutPlan(checkoutPlan?.id || query.get('plan'));
  if(!checkoutPlan) {
    root.innerHTML=title(t('checkout'),'STREAMHARBOR TV')+note(t('noPlans'))+'<a class="button button-outline checkout-back" href="/#plans">'+label('navPlans')+'</a>';
    return;
  }
  priceQuote={ subtotal:checkoutPlan.amount, discount:0, total:checkoutPlan.amount };
  root.innerHTML='<div class="checkout-shell"><a class="checkout-return" href="/#plans">← '+label('navPlans')+'</a>'
    +title(t('prepareInvoice'),'STREAMHARBOR TV',t('invoiceIntro'))
    +'<div class="checkout-layout"><div class="checkout-options">'
    +'<section class="panel checkout-option"><div class="checkout-section-head"><span>01</span><h2>'+label('selectPass')+'</h2></div>'
    +'<fieldset class="checkout-passes"><legend class="sr-only">'+label('selectPass')+'</legend>'
    +boot.plans.map(plan=>'<label class="checkout-pass"><input type="radio" name="pass" value="'+safe(plan.id)+'" '+(plan.id===checkoutPlan.id?'checked':'')
      +'><span><strong>'+safe(planName(plan))+'</strong><small>'+safe(duration(plan.months))+'</small></span><b>'+safe(toMoney(plan.amount))+'</b></label>').join('')
    +'</fieldset><label class="checkout-country">'+label('country')+'<select class="control" id="checkout-country"><option value="">'+label('countryPick')+'</option>'+regionOptions()+'</select></label></section>'
    +'<section class="panel checkout-option" id="checkout-account"><div class="checkout-section-head"><span>02</span><h2>'+label('checkoutAccount')+'</h2></div>'
    +(boot.user?'<p class="muted">'+safe(boot.user.email)+'</p>':'<div id="checkout-auth">'+authFields(authMode,checkoutPlan.id)+'</div>')+'</section>'
    +'<section class="panel checkout-option"><div class="checkout-section-head"><span>03</span><h2>'+label('couponCode')+'</h2></div>'
    +'<form class="stack" id="coupon-form"><label class="sr-only" for="coupon-code">'+label('couponCode')+'</label><div class="coupon-fields">'
    +'<input id="coupon-code" name="coupon" maxlength="32" value="'+safe(checkoutCoupon)+'" autocomplete="off" spellcheck="false" placeholder="'+label('enterCoupon')+'">'
    +'<button class="button button-outline" type="submit">'+label('applyCoupon')+'</button><button class="button button-outline" id="coupon-clear" type="button" hidden>'+label('removeCoupon')+'</button></div>'+result+'</form></section></div>'
    +'<aside class="panel checkout-summary stack"><header><p class="eyebrow">'+label('orderSummary')+'</p><h2 id="summary-plan"></h2><p id="summary-plan-meta" class="muted"></p></header>'
    +'<dl class="checkout-breakdown" id="checkout-breakdown" aria-live="polite"></dl><p id="checkout-estimate" class="local-amount" hidden></p><p class="muted">'+label('noAutoRenew')+'</p>'
    +checkoutInvoice()
    +'<div class="checkout-policy"><a href="/terms">'+label('terms')+'</a><a href="/privacy">'+label('privacy')+'</a><a href="/refunds">'+label('refundPolicy')+'</a></div>'
    +'<a class="checkout-return" href="/?chat=1">'+label('needHelp')+'</a></aside></div></div>';
  bindRegion('#checkout-country');
  if(!boot.user) bindCheckoutAuth();
  function bindCheckoutAuth() {
    bindAuth(authMode,mode=>{
      authMode=mode;$('#checkout-auth').innerHTML=authFields(authMode,checkoutPlan.id);bindCheckoutAuth();
    });
  }
  paintOrderSummary(Boolean(checkoutCoupon));
  const couponForm=$('#coupon-form');
  onSubmit('#coupon-form',(values,form)=>verifyCoupon(String(values.get('coupon')).trim(),form));
  $('#coupon-clear').onclick=()=>{ clearCoupon();feedback(couponForm,''); };
  if(checkoutCoupon) verifyCoupon(checkoutCoupon,couponForm);
  for(const input of document.querySelectorAll('[name="pass"]')) input.onchange=()=>{
    if(!input.checked) return;
    checkoutPlan=chooseCheckoutPlan(input.value);
    history.replaceState(null,'','/checkout?plan='+encodeURIComponent(checkoutPlan.id));
    if(!boot.user) {
      const google=$('#google-sign-in');
      if(google) google.href=googleUrl(checkoutPlan.id);
    }
    priceQuote={ subtotal:checkoutPlan.amount, discount:0, total:checkoutPlan.amount };
    paintOrderSummary(Boolean(checkoutCoupon));
    if(checkoutCoupon) verifyCoupon(checkoutCoupon,couponForm);
  };
  onSubmit('#invoice-form',async(values,form)=>{
    const key=invoiceKey();
    invoiceBusy=true;
    try {
      const request=await api('/api/invoices/request',{planId:checkoutPlan.id,coupon:checkoutCoupon,country:selectedCountry,expectedTotal:priceQuote.total});
      lastInvoice={key,id:request.id,number:request.whatsapp};
      if(form.isConnected && key===invoiceKey()) {
        feedback(form,t('invoiceReferenceReady'),true);
        paintInvoiceLink();
        $('#checkout-chat')?.focus();
      }
    } finally {
      invoiceBusy=false;paintInvoiceLink();
    }
  });
}
function orderCard(order) {
  const reference=order.reference || order.id;
  const expiry=['active','expired'].includes(order.status)?accessTime(order.expires_at):'';
  return '<article class="order-card" id="'+safe(accountOrderId(order))+'" tabindex="-1"><div class="order-head"><h3>'+safe(order.plan_name)+'</h3>'+customerOrderStatus(order.status)
    +'</div><p class="muted">'+safe(duration(order.months))+' · '+safe(toMoney(order.amount))+' · '+safe(day(order.created_at))
    +'</p>'+refLine('orderReference',reference)
    +(order.invoice_reference?refLine('invoiceReference',order.invoice_reference):'')
    +(order.coupon?'<p class="muted">'+label('couponCode')+': '+safe(order.coupon)+'</p>':'')
    +(order.country?'<p class="muted">'+label('country')+': '+safe(countryName(order.country))+'</p>':'')
     +(expiry?'<p>'+expiryLabel(order.status)+' <strong>'+expiry+'</strong></p>':'')
     +(order.status==='paid'?'<p class="muted">'+label('accessPreparing')+'</p>':'')
    +(order.setup_note?'<p class="setup-note"><strong>'+label('setup')+':</strong> '+safe(order.setup_note)+'</p>':'')
    +(order.access_url?'<a class="button button-small button-outline" rel="noopener noreferrer" target="_blank" href="'+safe(order.access_url)+'">'+label('setup')+'</a>':'')
     +'<div class="portal-links order-details-links"><a class="access-link" href="'+confirmationHref(reference)+'">'+label('orderConfirmation')+'</a>'
     +(paymentReceiptData(order)?'<a class="access-link" href="'+receiptHref(reference)+'">'+label('receiptTitle')+'</a>':'')+'</div>'
    +'</article>';
}
function invoiceCard(invoice) {
  const state=invoice.order_reference?'recorded':invoice.status;
  const needsFollowup=['requested','contacted'].includes(state);
  return '<article class="order-card"><div class="order-head"><strong>'+safe(invoice.plan_name)+'</strong>'+customerStatus(state)+'</div>'
    +'<p class="muted">'+refLine('invoiceReference',invoice.id)+' · '+safe(toMoney(invoice.amount))+'</p>'
    +(state==='recorded'?'<a class="access-link" href="'+confirmationHref(invoice.order_reference)+'">'+label('orderReference')+': '+refCode(invoice.order_reference)+'</a>':'')
    +(needsFollowup?'<p class="muted">'+label('accessInvoiceHelp')+'</p><a class="access-link" href="/?chat=1&amp;invoice='
      +encodeURIComponent(invoice.id)+'">'+label('invoiceChat')+'</a>':'')+'</article>';
}
function accessTile({heading,state='',name,copy,expiry,href,action}) {
  const when=accessTime(expiry);
  return '<article class="order-card access-card" data-state="'+safe(state)+'"><div class="order-head"><h3>'+label(heading)+'</h3>'
    +(state?customerStatus(state):'')+'</div>'
    +(name?'<p class="access-name">'+safe(name)+'</p>':'')+(copy?'<p class="muted">'+label(copy)+'</p>':'')
    +(when?'<p class="access-expiry">'+expiryLabel(state)+' '+when+'</p>':'')
    +(href?'<a class="access-link" href="'+safe(href)+'">'+label(action)+'</a>':'')+'</article>';
}
function accountAccess({orders,trial}) {
  const nearest=orders.filter(order=>order.status==='active').sort((a,b)=>a.expires_at.localeCompare(b.expires_at))[0];
  const pass=nearest || orders.find(order=>order.status==='paid') || orders.find(order=>order.status==='expired');
  const passTile={heading:'accessPass',copy:'accessNoPass',href:'/plans',action:'browsePlans'};
  if(pass) {
    const state=pass.status, ended=state==='expired';
    const canRenew=ended && boot.invoiceAssistance && boot.plans.some(plan=>plan.id===pass.plan_id);
    Object.assign(passTile,{state,name:pass.plan_name,expiry:pass.expires_at,
      copy:ended?'accessEnded':state==='paid'?'accessPreparing':'',
      href:ended?(canRenew?'/checkout?plan='+encodeURIComponent(pass.plan_id):'/plans'):'#'+accountOrderId(pass),
      action:ended?(canRenew?'accessRenew':'browsePlans'):state==='active'?'accessViewSetup':'accessViewOrder'});
  }
  const trialTile=trial?{
    heading:'freeTrial',state:trial.status,name:[trial.plan_name,trial.device].filter(Boolean).join(' · '),expiry:trial.expires_at,
    copy:({pending:'trialPending',active:'accessTrialReady',declined:'accessTrialDeclined',expired:'accessEnded'})[trial.status],
    href:'/trial',action:'trialStatus',
  }:{heading:'freeTrial',copy:boot.trialEnabled?'accessTrialStart':'trialPaused',href:boot.trialEnabled?'/trial':'',action:'requestTrial'};
  return '<section class="panel stack account-access" id="access" tabindex="-1" aria-labelledby="account-access-title"><header><h2 id="account-access-title">'
    +label('accessHeading')+'</h2><p class="muted">'+label('accessIntro')+'</p></header><div class="account-access-grid">'
    +accessTile(passTile)+accessTile(trialTile)+'</div></section>';
}
function renderPaymentReceipt(receipt,reference) {
  const back='<a class="button button-outline" href="'+confirmationHref(reference)+'">'+label('orderConfirmation')+'</a>';
  if(!receipt) {
    root.innerHTML='<div class="portal-narrow">'+title(t('receiptTitle'),'STREAMHARBOR TV')+note(t('receiptUnavailable'))+back+'</div>';
    return;
  }
  const row=(key,value)=>'<div><dt>'+label(key)+'</dt><dd>'+value+'</dd></div>';
  root.innerHTML='<div class="portal-narrow receipt-page stack"><article class="panel stack payment-receipt" id="payment-receipt" aria-labelledby="receipt-heading">'
    +'<header><p class="eyebrow">STREAMHARBOR TV</p><h1 id="receipt-heading">'+label('receiptTitle')+'</h1></header>'
    +'<dl class="receipt-facts">'+row('orderReference',refCode(receipt.reference))
    +(receipt.invoiceReference?row('invoiceReference',refCode(receipt.invoiceReference)):'')
    +row('accessPass',safe(receipt.planName+' · '+duration(receipt.months)))
    +row('receiptRecordedAt',accessTime(receipt.paidAt,'UTC'))+'</dl>'
    +'<div class="receipt-total"><span>'+label('receiptPaidAmount')+'</span><strong>'+safe(toMoney(receipt.amount))+'</strong></div>'
    +'<p class="receipt-note">'+label('receiptDocumentNote')+'</p></article><div class="receipt-actions portal-links">'
    +'<button id="print-receipt" class="button" type="button">'+label('receiptPrint')+'</button>'+back+'</div></div>';
  $('#print-receipt').onclick=()=>window.print();
}
async function confirmationPage(attempt=0) {
  if(!boot.user) return authBox();
  const id=query.get('order') || '';
  const {order}=await api('/api/order/confirmation?order='+encodeURIComponent(id));
  const reference=order.reference || order.id;
  const receipt=paymentReceiptData(order);
  if(receiptView) return renderPaymentReceipt(receipt,reference);
  const confirmed=['paid','active'].includes(order.status);
  const expiry=['active','expired'].includes(order.status)?accessTime(order.expires_at):'';
  if(confirmed && sessionStorage.getItem('streamharbor-pending-order')===order.id) {
    if(cartPass()===order.plan_id) setCart('');
    sessionStorage.removeItem('streamharbor-pending-order');
  }
  root.innerHTML='<div class="portal-narrow confirmation-page">'+title(t('orderConfirmation'),'STREAMHARBOR TV',
      confirmed?t('orderConfirmed'):order.status==='pending'?t('checkingPayment'):'')+'<article class="panel stack"><div class="order-head"><h2>'+safe(order.plan_name)
       +'</h2>'+customerOrderStatus(order.status)+'</div><p class="muted">'+safe(duration(order.months))+' · '+safe(day(order.created_at))+'</p>'
       +copyableReference('orderReference',reference)
       +(order.invoice_reference?copyableReference('invoiceReference',order.invoice_reference):'')
       +(expiry?'<p>'+expiryLabel(order.status)+' <strong>'+expiry+'</strong></p>':'')
       +(order.status==='paid'?note(t('accessPreparing')):order.status==='expired'?note(t('accessEnded')):'')
       +'<div class="price-summary"><span>'+label('totalPrice')+'</span><strong>'
        +safe(toMoney(order.amount))+'</strong></div><a class="button" href="/account#'+safe(accountOrderId(order))+'">'
        +label(order.status==='active'?'accessViewSetup':'accessViewOrder')+'</a>'
        +(receipt?'<a class="button button-outline" href="'+receiptHref(reference)+'">'+label('receiptTitle')+'</a>':'')
       +'<div class="portal-links"><a class="button button-outline" href="/?chat=1&amp;order='+encodeURIComponent(reference)+'">'+label('chat')+'</a>'
       +whatsappButton(boot.whatsapp,t('waGreeting')+'\n'+t('orderReference')+': '+reference)+'</div>'
      +(order.status==='pending'?'<button class="button button-outline" type="button" id="check-payment">Check again</button>':'')+'</article></div>';
  const refresh=$('#check-payment');
  if(refresh) refresh.onclick=()=>{clearTimeout(orderTimer);confirmationPage().catch(showFatal);};
  if(order.status==='pending' && attempt<8) orderTimer=setTimeout(()=>confirmationPage(attempt+1).catch(showFatal),4000);
}
const accountSections=new Set(['#access','#orders','#settings','#review']);
function focusAccountSection() {
  if(locationPath!=='/account' || !(accountSections.has(location.hash) || /^#order-[a-z0-9-]{1,36}$/i.test(location.hash))) return;
  const target=document.getElementById(location.hash.slice(1));
  if (!target) return;
  target.scrollIntoView({block:'start'});
  target.focus({preventScroll:true});
}
window.addEventListener('hashchange',focusAccountSection);
function customerReview({review,eligible}) {
  const current=review && review.state!=='withdrawn'?review:null;
  const states={pending:'reviewPending',published:'reviewPublished',hidden:'reviewHidden'};
  return '<h2>'+label('writeReview')+'</h2>'
    +(current?'<p class="notice">'+label(states[current.state])+'</p>':'')
    +(eligible?'<p class="muted">'+label('reviewPermission')+'</p><form class="stack" id="review-form">'
      +'<label>'+label('reviewPublicName')+'<input name="name" maxlength="40" minlength="2" required value="'+safe(current?.display_name)+'"></label>'
      +'<label>'+label('reviewRating')+'<select class="control" name="rating" required><option value="">'+label('reviewRating')+'</option>'
      +[5,4,3,2,1].map(n=>'<option value="'+n+'"'+(current?.rating===n?' selected':'')+'>'+n+' / 5</option>').join('')
      +'</select></label><label>'+label('reviewComment')+'<textarea name="body" maxlength="500" minlength="20" rows="4" required>'+safe(current?.body)+'</textarea></label>'
      +'<label class="check-label"><input type="checkbox" name="consent" required>'+label('reviewConsent')+'</label>'
      +result+'<button type="submit" class="button">'+label('reviewSubmit')+'</button></form>':note(t('reviewEligibility')))
    +(current?'<button type="button" class="button button-small button-outline" id="withdraw-review">'+label('reviewWithdraw')+'</button>':'')
    +'<p class="status-text" role="status" id="review-result"></p>';
}
function mountCustomerReview(data) {
  const panel=$('#review');
  panel.innerHTML=customerReview(data);
  onSubmit('#review-form',async values=>{
    const next=await api('/api/account/review',{name:values.get('name'),rating:Number(values.get('rating')),body:values.get('body'),consent:values.has('consent')});
    mountCustomerReview({...data,...next});
    $('#review-result').textContent=t('reviewPending');
  });
  const withdraw=$('#withdraw-review');
  if (withdraw) withdraw.onclick=async()=>{
    if(!confirm(t('reviewWithdrawConfirm'))) return;
    withdraw.disabled=true;
    try { const next=await api('/api/account/review',{action:'withdraw'});mountCustomerReview({...data,...next});$('#review-result').textContent=t('reviewWithdrawn'); }
    catch(error) { $('#review-result').textContent=error.message; }
    finally { withdraw.disabled=false; }
  };
}
async function account() {
  if(!boot.user) return authBox();
  const [current,review]=await Promise.all([
    api('/api/account'),boot.user.role==='customer'?api('/api/account/review').catch(()=>null):null,
  ]);
  const payment=query.get('payment');
  root.innerHTML=title(t('myAccount'),'STREAMHARBOR TV',t('accountWelcome').replace('{name}',()=>current.user.name))
    +(payment==='received'?note('Returned from checkout. Payment status updates after confirmation from Stripe.'):'')
     +(current.user.role==='customer'?accountAccess(current):'')
    +'<div class="portal-grid account-grid"><section class="panel stack" id="orders" tabindex="-1"><div class="order-head"><h2>'
     +label('orders')+'</h2><a class="button button-small" href="/plans">'+label('browsePlans')+'</a></div><div class="order-list">'
     +(current.orders.length?current.orders.map(orderCard).join(''):note(t('accessNoOrders')))
    +'</div>'+(current.invoices.length?'<div class="invoice-history stack"><h2>'+label('invoiceHistory')+'</h2>'
      +current.invoices.map(invoiceCard).join('')+'</div>':'')
    +'</section><aside class="panel stack" id="settings" tabindex="-1"><h2>'+label('settings')+'</h2><form class="stack" id="profile">'
    +'<label>'+label('displayName')+'<input name="name" value="'+safe(current.user.name)+'" maxlength="80" required></label>'
     +'<p class="muted">'+safe(current.user.email)+'</p>'
     +(current.user.reference?'<p>'+refLine('customerReference',current.user.reference)+'</p>':'')
     +result+'<button class="button button-outline" type="submit">'+label('save')+'</button></form>'
    +'<div class="portal-links"><a class="button button-small button-outline" href="/?chat=1">'+label('support')+'</a>'
     +'<a class="button button-small button-outline" href="/help">'+label('helpGuides')+'</a>'
     +whatsappButton(boot.whatsapp,t('waGreeting'))
    +(current.user.role!=='customer'?'<a class="button button-small" href="/tv/admin">Admin workspace</a>':'')
    +'</div></aside></div>'
    +(boot.user.role==='customer'?'<section class="panel stack account-review" id="review" tabindex="-1">'+(review?'':note(t('reviewsUnavailable')))+'</section>':'');
  onSubmit('#profile',async(values,form)=>{await api('/api/account',{name:values.get('name')});feedback(form,'Profile saved.',true);});
  if (review) mountCustomerReview(review);
  focusAccountSection();
}
const devices=['Smart TV','Fire TV','Android','iOS','Windows','macOS','Other'];
async function trialPage() {
  const selected=boot.plans.find(plan=>plan.id===query.get('plan'));
  if(!boot.user && boot.trialEnabled) {
    root.innerHTML=title(t('freeTrial'),'STREAMHARBOR TV',t('trialTeaser'))+'<div class="panel portal-narrow">'+authFields(authMode,selected?.id)+'</div>';
    bindAuth(authMode,mode=>{authMode=mode;trialPage().catch(showFatal);});return;
  }
  const {trial}=boot.user?await api('/api/trial'):{trial:null};
  root.innerHTML=title(t('freeTrial'),'STREAMHARBOR TV',trial || !boot.trialEnabled?'':t('trialTeaser'))+'<section class="panel stack portal-narrow">'
     +(trial?'<div class="order-head"><h2>'+label('trialStatus')+'</h2>'+customerStatus(trial.status)+'</div><p class="muted">'+safe(trial.device)+' · '+safe(countryName(trial.country))+(trial.plan_name?' · '+safe(trial.plan_name):'')+'</p>'
       +(trial.expires_at?'<p>'+expiryLabel(trial.status)+' '+accessTime(trial.expires_at)+'</p>':'')
      +(trial.note?'<p class="setup-note">'+safe(trial.note)+'</p>':'')+(trial.status==='pending'?note(t('trialPending')):'')
       :!boot.trialEnabled?note(t('trialPaused'))+(!boot.user?'<a class="button button-outline" href="/account">'+label('signIn')+'</a>':'')
       :'<form class="stack" id="trial-form"><label>'+label('country')+'<select class="control" name="country" id="trial-country" required><option value="">'+label('countryPick')+'</option>'+regionOptions()+'</select></label>'
      +'<label>'+label('selectPass')+'<select class="control" name="planId"><option value="">'+label('freeTrial')+'</option>'
      +boot.plans.map(plan=>'<option value="'+safe(plan.id)+'"'+(plan===selected?' selected':'')+'>'+safe(planName(plan))+'</option>').join('')+'</select></label>'
      +'<label>'+label('devicePick')+'<select class="control" name="device" required>'+devices.map(d=>'<option>'+safe(d)+'</option>').join('')+'</select></label>'
      +result+'<button class="button" type="submit">'+label('requestTrial')+'</button></form>')
    +'<div class="portal-links"><a class="button button-outline" href="/help">'+label('helpGuides')+'</a><a class="button button-outline" href="/?chat=1">'+label('chat')+'</a></div></section>';
  bindRegion('#trial-country');
  onSubmit('#trial-form',async values=>{await api('/api/trial',Object.fromEntries(values));await trialPage();});
}
function regionsPage() {
  const total=boot.channelCount;
  const featureKeys=['featureSport','featureFilm','featureWorld','featureTV','featureDocs','featureCulture'];
  root.innerHTML=title(t('regionLineup'),'STREAMHARBOR TV',t('availability'))+'<div class="portal-grid"><section class="panel stack">'
    +'<h2>'+label('countryPick')+'</h2><label class="sr-only" for="region-picker">'+label('country')+'</label><select class="control" id="region-picker"><option value="">'+label('countryPick')+'</option>'
    +regionOptions()+'</select><p id="region-choice" class="notice" role="status"></p><p class="muted">'+label('regionVerify')+'</p>'
    +'<div class="portal-links">'+(boot.trialEnabled?'<a class="button" href="/trial">'+label('requestTrial')+'</a>':'')
    +'<a class="button button-outline" href="/?chat=1">'+label('chat')+'</a></div></section>'
    +'<aside class="panel stack"><h2>'+label('lineupCategories')+'</h2>'
    +(total?'<p class="amount">'+safe(new Intl.NumberFormat(currentLanguage()).format(total))+'+ '+label('channels')+'</p>':'')
    +'<ul class="lineup-list">'+featureKeys.map(key=>'<li>'+label(key)+'</li>').join('')+'</ul></aside></div>';
  bindRegion('#region-picker');
  const select=$('#region-picker'), update=select.onchange;
  const preview=()=>$('#region-choice').textContent=select.value?countryName(select.value)+' · '+t('regionVerify'):t('countryPick');
  select.onchange=()=>{update();preview();};
  preview();
}
const helpTopics=[
  ['android','Android phone, tablet & Android TV',[
    'Update Android or Google TV, leave enough free storage, and connect to a stable network.',
    'Look for the compatible player named in your account in Google Play. Check the developer and device compatibility before installing.',
    'Open the player. Choose the source or login type specified in your active order. Enter only the details from your account.',
    'Load the source, then test one listed channel. On Android TV, verify that the player supports your remote and TV model.',
  ]],
  ['fire','Amazon Fire TV',[
    'Update Fire OS and make sure your device is registered to the correct Amazon region.',
    'Search the Amazon Appstore for the player listed in your order, then install it and open it.',
    'Enter the setup details shown in your account. If the official app is unavailable, ask support for a compatible option for your model.',
  ]],
  ['smart','Samsung, LG and other Smart TVs',[
    'Check the TV settings for brand, model, year and operating system. Samsung Tizen and LG webOS use different app stores.',
    'Install a compatible player from your TV’s store and confirm how it accepts your provider’s setup format.',
    'Follow the instructions in your active order and test playback. For older models without a supported app, use a compatible streaming device.',
  ]],
  ['ios','iPhone, iPad and Apple TV',[
    'Check that the compatible player supports your specific device and iOS, iPadOS or tvOS version.',
    'Install it from the App Store, open it and import the source using the setup instructions in your account.',
    'If the provider supports casting, connect both devices to the same local network and use your player’s casting control.',
  ]],
  ['desktop','Windows and macOS',[
    'Use a current desktop player recommended for your setup format.',
    'Open the player’s network source or playlist import screen and follow the instructions in your account.',
    'Confirm playback on a single device before using additional devices. Keep your source URL and credentials private.',
  ]],
];
function helpPage() {
  const deviceNote=currentLanguage()==='en' && boot.storefront?.deviceNote;
  root.innerHTML=title(t('helpGuides'),'STREAMHARBOR TV','Start with your device, then use the exact setup instructions in your active order.')
    +(deviceNote?note(deviceNote):'')
    +'<div class="admin-layout help-layout"><nav class="panel stack help-menu" aria-label="Setup topics">'
    +helpTopics.map(([id,name])=>'<a href="/help#'+id+'">'+safe(name)+'</a>').join('')+'<a href="#troubleshooting">Troubleshooting</a><a href="/?chat=1">'+label('chat')+'</a></nav>'
    +'<div class="stack"><section class="panel"><h2>Before you start</h2><p class="muted">Check that your pass or trial is active. Open My Account for your setup details and device limit. Confirm the player, connection format and app-store region before buying any separate app.</p></section>'
     +helpTopics.map(([id,name,steps])=>{
       const platformNote=currentLanguage()==='en' && deviceGuideNote(boot.storefront,id);
       return '<section id="'+id+'" class="panel help-article"><h2>'+safe(name)+'</h2>'+(platformNote?note(platformNote):'')+'<ol>'
         +steps.map(step=>'<li>'+safe(step)+'</li>').join('')+'</ol></section>';
     }).join('')
    +'<section class="panel help-article" id="troubleshooting"><h2>Troubleshooting</h2>'
    +'<details><summary>Source or login is rejected</summary><p>Check for extra spaces, the correct source type and an active subscription. Never post login details in a public message.</p></details>'
    +'<details><summary>Playback buffers or stops</summary><p>Test on one device, pause other large downloads, restart the player and router, and try Ethernet or a stronger Wi-Fi connection. Note the error and affected channel.</p></details>'
    +'<details><summary>Channels or program guide are missing</summary><p>Refresh the source and guide in your player, check the time zone and ask support whether the item is available in your region.</p></details>'
    +'<details><summary>Too many simultaneous streams</summary><p>Stop playback on another device, wait for the player to disconnect, then try again. Check the simultaneous connection limit on the order.</p></details>'
    +'<details><summary>App does not appear in the store</summary><p>Check the exact model, OS and region. Share them with support so the team can suggest a compatible app or device.</p></details></section></div></div>';
  if(location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
function planEdit(plan=null) {
  return '<form class="panel stack plan-edit" data-id="'+safe(plan?.id)+'"><h3>'+safe(plan?plan.name:'Create a plan')+'</h3>'
    +'<label>Plan name<input name="name" maxlength="40" required value="'+safe(plan?.name)+'"></label>'
    +'<label>Duration in months<input type="number" name="months" min="1" max="60" value="'+safe(plan?.months)+'" required></label>'
    +'<label>Price in EUR<input type="number" name="amount" min="1" max="1000" step="0.01" value="'+(plan?(plan.amount/100).toFixed(2):'')+'" required></label>'
    +'<label>Simultaneous streams<input type="number" name="connections" min="1" max="10" value="'+(plan?.connections || 1)+'" required></label>'
    +'<label class="check-label"><input name="enabled" type="checkbox" '+(!plan||plan.enabled?'checked':'')+'>Visible in store</label>'
    +result+'<button type="submit" class="button button-small button-outline">'+(plan?'Save plan':'Create plan')+'</button></form>';
}
function supportSettings() {
  const settings=admin.settings;
  const check=(name,label)=>'<label class="check-label"><input type="checkbox" name="'+name+'" '+(settings[name]?'checked':'')+'>'+label+'</label>';
  return '<form class="panel stack" id="store-support-settings"><h2>Store settings</h2><p class="muted">Choose what customers can request and how they can reach support.</p>'
    +'<section class="stack" aria-labelledby="settings-requests-heading"><h3 id="settings-requests-heading">Trials and checkout</h3>'
    +check('trialEnabled','Accept new free trial requests')+check('invoiceEnabled','Accept new invoice requests')
    +'<p class="muted">Pausing requests does not change existing trials, invoices or orders.</p>'
    +'<label>Free trial duration (hours)<input type="number" name="trialHours" min="1" max="168" step="1" value="'+safe(settings.trialHours)+'" required></label>'
    +'<p class="muted">Duration applies when a trial is activated. Existing expiry dates do not change.</p></section>'
    +'<section class="stack" aria-labelledby="settings-coverage-heading"><h3 id="settings-coverage-heading">Country coverage</h3>'
    +'<label>Supported country codes<textarea name="regionCodes" aria-describedby="settings-coverage-tip" maxlength="240" rows="3" spellcheck="false">'
    +safe(settings.regionCodes)+'</textarea></label><p class="muted" id="settings-coverage-tip">Use up to 40 two-letter codes (e.g. GB, IE, PK), separated by commas or spaces. '
    +'Leave this blank to use the hosting defaults: '+safe(settings.defaultRegions.join(', '))+'.</p></section>'
    +'<section class="stack" aria-labelledby="settings-contact-heading"><h3 id="settings-contact-heading">Contact and assistance</h3>'
    +'<label>WhatsApp number<input type="tel" autocomplete="off" name="whatsappNumber" maxlength="30" value="'+safe(settings.whatsappNumber?'+'+settings.whatsappNumber:'')+'"></label>'
    +'<label>Support email (optional)<input type="email" name="supportEmail" maxlength="254" value="'+safe(settings.supportEmail)+'"></label>'
    +check('whatsappEnabled','Show WhatsApp links')+check('autoAnswers','Enable live-chat automatic answers')+'</section>'
    +result+'<button class="button" type="submit">Save store settings</button></form>';
}
function storefrontSettings() {
  const content=admin.settings.storefront;
  const field=(key)=>{
    const [name,limit]=storefrontCopyFields[key];
    const value=safe(content[key]);
    return '<label>'+safe(name)+(limit>100
      ?'<textarea name="'+key+'" maxlength="'+limit+'" rows="3">'+value+'</textarea>'
      :'<input name="'+key+'" maxlength="'+limit+'" value="'+value+'">')+'</label>';
  };
  return '<form class="panel stack" id="storefront-settings"><div class="order-head"><div><h2>Site content</h2>'
    +'<p class="muted">Change the opening banner and public copy. Blank fields use the default text; custom copy appears in English.</p></div>'
    +'<a class="button button-small button-outline" href="/" target="_blank" rel="noopener">Open storefront</a></div>'
    +'<section class="stack"><h3>Opening banner</h3><label>Featured scene<select class="control" name="openingScene">'
    +homeScenes.map(scene=>'<option value="'+scene.id+'" '+(scene.id===content.openingScene?'selected':'')+'>'+safe(scene.label)+'</option>').join('')
    +'</select></label>'+field('heroLine1')+field('heroLine2')+field('heroIntro')+'</section>'
    +'<section class="stack"><h3>Experience section</h3>'+field('experienceTitle')+field('experienceIntro')+'</section>'
     +'<section class="stack"><h3>Device guides</h3><p class="muted">These notes are public on the Devices and Setup guides pages. Do not include access URLs or credentials.</p>'
     +field('deviceNote')+'<details><summary>Device-specific setup notes</summary><div class="stack">'
     +Object.values(deviceGuideFields).map(([key])=>field(key)).join('')+'</div></details></section>'
     +result+'<button class="button" type="submit">Save site content</button></form>';
}
function billingSearch() {
  return '<form class="stack" id="billing-search"><label for="billing-reference">Order, invoice, or customer reference</label>'
    +'<div class="coupon-fields"><input id="billing-reference" name="reference" type="search" maxlength="36" autocomplete="off" spellcheck="false" value="'+safe(billingLookup)+'">'
    +'<button class="button button-outline" type="submit">Find reference</button>'
    +(billingLookup?'<button class="button button-outline" id="clear-billing-search" type="button">Clear</button>':'')+'</div>'+result+'</form>';
}
function recordPager() {
  const pager=admin.recordPage;
  if(!pager || pager.page===1 && !pager.more) return '';
  return '<div class="order-head"><p class="muted" role="status">Page '+safe(pager.page)+'</p><div class="portal-links">'
    +'<button class="button button-small button-outline" type="button" data-record-page="'+safe(pager.page-1)+'"'+(pager.page===1?' disabled':'')+'>Previous</button>'
    +'<button class="button button-small button-outline" type="button" data-record-page="'+safe(pager.page+1)+'"'+(!pager.more?' disabled':'')+'>Next</button></div></div>';
}
function adminInvoices() {
  return '<div class="panel stack"><div><h2>Invoice requests</h2><p class="muted">Follow up in Live Chat or WhatsApp. Record payment only after confirming it was received offline.</p></div>'
    +billingSearch()
    +(admin.invoices.length?table(['Invoice reference','Customer','Pass','Quote','Status','Order / action'],admin.invoices.map(row=>cells(refCode(row.id),
      safe(row.email),safe(row.plan_name)+' · '+safe(duration(row.months)),safe(toMoney(row.amount)),safe(row.order_id?'Payment recorded':row.status),
      row.order_id?refCode(row.order_reference || row.order_id):tinyButton('Review','invoice',row.id))).join(''))
      :note(billingLookup?'No invoices match. Check the reference or clear the search.':'No invoice requests on this page.'))+recordPager()
    +'<dialog id="invoice-review" class="console-dialog"><form class="panel stack" id="invoice-review-form"><h2>Review invoice request</h2><p id="invoice-review-meta" class="muted"></p><input type="hidden" name="id">'
    +'<label>Status<select name="status" class="control"><option value="requested">Requested</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></label>'
    +'<label>Staff note<textarea name="note" maxlength="1000"></textarea></label>'+result
    +'<div class="portal-links"><button class="button button-outline" id="invoice-review-cancel" type="button">Cancel</button><button class="button button-outline" type="submit">Save request</button>'
    +(admin.user.role==='owner'?'<button class="button" id="invoice-record-paid" type="button">Record offline payment</button>':'')+'</div></form></dialog></div>';
}
const tinyButton=(text,action,id)=>'<button class="button button-small button-outline" type="button" data-'+action+'="'+safe(id)+'">'+safe(text)+'</button>';
const customerEmailButton=(id,context='',kind='')=>'<button class="button button-small button-outline" type="button" data-customer-email="'+safe(id)
  +'" data-email-context="'+safe(context)+'" data-email-kind="'+safe(kind)+'">Prepare email</button>';
let refundsInProgress=false;
function adminOrders() {
  const owner=admin.user.role==='owner';
  return '<div class="panel stack"><h2>Orders</h2>'+billingSearch()+(admin.orders.length?table(['Order reference','Customer','Pass','Total','Status','Actions'],
    admin.orders.map(order=>cells(refCode(order.reference || order.id)+(order.invoice_reference?'<br>'+refLine('invoiceReference',order.invoice_reference):''),
      safe(order.name)+'<br><small class="muted">'+safe(order.email)+'</small>'
      +(order.customer_reference?'<br>'+refCode(order.customer_reference):''),
      safe(order.plan_name)+'<br><small class="muted">'+safe(day(order.created_at))+(order.coupon?' · '+safe(order.coupon):'')+'</small>',
      safe(toMoney(order.amount)),status(order.effective_status || order.status),
      '<div class="portal-links">'+(order.status==='paid'?tinyButton('Activate','activate',order.id):'')
      +(owner&&['paid','active'].includes(order.status)?tinyButton('Refund','refund',order.id):'')
      +(owner?customerEmailButton(order.user_id,order.id,'order'):'')+'</div>')).join(''))
    :note(billingLookup?'No orders match. Check Invoices for unpaid requests, or clear the search.':'No orders on this page.'))+recordPager()+'<p class="status-text" role="status" id="order-error"></p>'
    +'<dialog id="activation-dialog" class="console-dialog"><form class="panel stack" id="activate-form"><h2>Activate order</h2>'
    +'<input type="hidden" name="id"><label>HTTPS access link<input name="access" type="url" maxlength="500"></label>'
    +'<label>Setup instructions<textarea name="note" maxlength="1000"></textarea></label>'+result
    +'<div class="portal-links"><button type="button" id="cancel-activate" class="button button-outline">Cancel</button><button type="submit" class="button">Activate</button></div></form></dialog></div>';
}
function adminUsers() {
  const filters=[['all','All accounts'],['empty','No order, invoice or trial'],['awaiting-pass','Awaiting pass'],['active-pass','Active pass'],
    ['active-trial','Active trial'],['pending-trial','Pending trial'],['ended-trial','Ended trial']];
  const {page,size,more}=admin.accountPage;
  const controls='<form id="admin-account-search" class="stack"><div class="account-search-grid"><label>Search name, email or customer ID'
    +'<input type="search" name="q" maxlength="100" value="'+safe(accountLookup)+'"></label><label>Access status<select class="control" name="filter">'
    +filters.map(([key,word])=>'<option value="'+safe(key)+'"'+(accountFilter===key?' selected':'')+'>'+safe(word)+'</option>').join('')
    +'</select></label><button class="button button-outline" type="submit">Apply filters</button></div>'+result+'</form>';
  return '<div class="panel stack"><div><h2>All users</h2><p class="muted">Review customer access, trial and order history, and account notifications.</p></div>'+controls
    +(admin.users.length?table(['Account','Role','Passes','Trial','Actions'],admin.users.map(user=>cells(
      '<strong>'+safe(user.name)+'</strong><br><small class="muted">'+safe(user.email)+'</small><br>'+refCode(user.reference),safe(user.role),
      (user.active_passes?'<strong>'+safe(user.active_passes)+' active</strong>':'No active pass')+(user.awaiting_passes?'<br>'+safe(user.awaiting_passes)+' awaiting setup':'')
        +'<br><small class="muted">'+safe(user.order_count)+' total orders</small>',
      user.trial_status?status(user.trial_status)+(user.trial_expires_at?'<br><small class="muted">'+safe(day(user.trial_expires_at))+'</small>':''):'No trial',
      '<div class="portal-links">'+tinyButton('View details','account-detail',user.id)+(user.role==='customer'?customerEmailButton(user.id):'')
        +(user.role==='owner'?'':tinyButton(user.role==='support'?'Remove staff access':'Make support','role',user.id))+'</div>')).join('')):note('No accounts match the selected filters.'))
    +'<div class="order-head"><p class="muted" role="status">'+(admin.users.length?'Showing '+safe((page-1)*size+1)+'–'+safe((page-1)*size+admin.users.length):'No rows on this page')
    +' · Page '+safe(page)+'</p><div class="portal-links">'
    +'<button class="button button-small button-outline" type="button" data-account-page="'+safe(page-1)+'"'+(page<=1?' disabled':'')+'>Previous</button>'
    +'<button class="button button-small button-outline" type="button" data-account-page="'+safe(page+1)+'"'+(!more?' disabled':'')+'>Next</button></div></div>'
    +'<p id="user-error" class="status-text" role="status"></p></div>';
}
function adminTrials() {
  return '<div class="panel stack"><h2>Trial requests</h2>'+(admin.trials.length ? table(['Customer','Country','Device','Status','Review'],
    admin.trials.map(item=>cells(safe(item.email),safe(countryName(item.country)),safe(item.device)+(item.plan_name?' · '+safe(item.plan_name):''),status(item.status)
      +(item.expires_at?'<br><small class="muted">End: '+safe(day(item.expires_at))+'</small>':''),
      '<div class="portal-links">'+(item.status==='pending'?tinyButton('Review','trial',item.user_id):'')
        +(admin.user.role==='owner'?customerEmailButton(item.user_id,item.user_id,'trial'):'')+'</div>')).join('')):note('No trial requests on this page.'))+recordPager()
    +'<dialog id="trial-review" class="console-dialog"><form class="panel stack" id="trial-review-form"><h2>Review trial</h2>'
    +'<input type="hidden" name="id"><label>Decision<select class="control" name="action"><option value="active">Activate for '+safe(admin.trialHours)+' hours</option><option value="declined">Decline</option></select></label>'
    +'<label>Setup instructions or reason<textarea name="note" maxlength="1500"></textarea></label>'+result
    +'<div class="portal-links"><button type="button" id="close-trial-review" class="button button-outline">Cancel</button><button type="submit" class="button">Save decision</button></div></form></dialog></div>';
}
function adminEmail() {
  const {configured,used,limit}=admin.emailUsage;
  const {enabled,renewalDays}=admin.notificationSettings;
  return '<div class="stack"><form id="admin-email-settings" class="panel stack"><h2>Automatic emails</h2>'
    +'<p class="muted">Turn service emails on or off by event. Sign-up, sign-in and password reset codes are always customer-requested.</p>'
    +'<div class="notification-grid">'+admin.notificationEvents.map(event=>'<label class="check-label notification-choice">'
      +'<input type="checkbox" name="'+safe(event.id)+'"'+(enabled[event.id]?' checked':'')+'>'
      +'<span><strong>'+safe(event.label)+'</strong><small class="muted">'+safe(event.when)+'</small></span></label>').join('')+'</div>'
    +'<label>Renewal reminder lead time (days)<input type="number" name="renewalDays" min="1" max="30" value="'+safe(renewalDays)+'" required></label>'
    +result+'<button class="button" type="submit">Save email settings</button></form>'
    +'<section class="panel stack"><h2>Email delivery</h2>'+note((configured?'SMTP configured. ':'SMTP not configured. ')
      +used+' of '+limit+' send attempts used in the last 24 hours.')
    +'<p class="muted">Sent means accepted by the SMTP server. It does not guarantee inbox placement.</p>'
    +(admin.mail.length?table(['Recipient','Subject','Status','Attempts','Queued at (UTC)'],admin.mail.map(mail=>
      cells(safe(mail.recipient),safe(mail.subject),status(mail.status),safe(mail.attempts),safe(day(mail.created_at)))).join('')):note('No email has been queued.'))
    +'</section></div>';
}
function accountDialogs() {
  return '<dialog id="admin-account-dialog" class="console-dialog" aria-labelledby="admin-account-heading"><section class="panel stack">'
    +'<h2 id="admin-account-heading">Account details</h2><div id="admin-account-body" class="stack"></div>'
    +'<div class="portal-links"><button class="button button-outline" id="close-admin-account" type="button">Close</button>'
    +'<button class="button" id="email-from-account" type="button" hidden>Prepare email</button></div></section></dialog>'
    +'<dialog id="admin-email-dialog" class="console-dialog" aria-labelledby="admin-email-heading"><form id="admin-email-form" class="panel stack">'
    +'<h2 id="admin-email-heading">Prepare customer email</h2><p id="admin-email-target" class="muted"></p>'
    +'<label>Email type<select id="admin-email-option" class="control" name="key" required></select></label>'
    +'<p><strong>Subject:</strong> <span id="admin-email-subject"></span></p>'
    +'<div class="notice admin-email-preview" id="admin-email-body" aria-label="Email preview"></div>'+result
    +'<div class="portal-links"><button class="button button-outline" id="close-admin-email" type="button">Close</button>'
    +'<button class="button" type="submit" disabled>Queue email</button></div></form></dialog>';
}
function bindAccountDialogs() {
  const details=$('#admin-account-dialog'), email=$('#admin-email-dialog');
  if(!details || !email) return;
  const select=$('#admin-email-option'), form=$('#admin-email-form'), send=form.querySelector('[type="submit"]');
  const target=$('#admin-email-target'), subject=$('#admin-email-subject'), preview=$('#admin-email-body');
  const fromDetails=$('#email-from-account');
  let selectedCustomer=null, options=[], lastQueued='', sending=false, emailVersion=0, detailVersion=0;
  const refreshPreview=()=>{
    const item=options.find(option=>option.key===select.value);
    subject.textContent=item?.subject || '—'; preview.textContent=item?.body || 'No email type selected.';
    send.disabled=sending || !item || item.key===lastQueued;
  };
  const openEmail=async(id,context='',kind='')=>{
    if(details.open) details.close();
    const version=++emailVersion;
    selectedCustomer=null;options=[];lastQueued='';sending=false;select.replaceChildren();
    target.textContent='Loading customer and eligible messages…'; refreshPreview(); feedback(form,'');
    email.showModal();
    try {
      const result=await api('/api/admin/mail/customer?user='+encodeURIComponent(id));
      if(version!==emailVersion || !email.open || !email.isConnected) return;
      selectedCustomer=result.customer; options=result.options;
      target.textContent='To: '+selectedCustomer.email+' · '+selectedCustomer.name;
      select.replaceChildren(...options.map(item=>new Option(item.label,item.key)));
      const relevant=options.find(item=>context && item.key.endsWith(':'+context)
        && (kind==='trial'?item.key.startsWith('trial-'):!item.key.startsWith('trial-') && !item.key.startsWith('welcome:')));
      if(relevant) select.value=relevant.key;
      refreshPreview();
    } catch(error) { if(version===emailVersion && email.open) {target.textContent='Customer email could not be prepared.'; feedback(form,error.message);} }
  };
  select.onchange=()=>{feedback(form,'');refreshPreview();};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!selectedCustomer || send.disabled) return;
    const key=select.value, version=emailVersion;
    sending=true;send.disabled=true;
    feedback(form,'Queueing email…');
    try {
      await api('/api/admin/mail/customer',{userId:selectedCustomer.id,key});
      if(version!==emailVersion) return;
      lastQueued=key;
      feedback(form,'Email queued. Check the Email tab for the SMTP status.',true);
    } catch(error) { if(version===emailVersion) feedback(form,error.message); }
    finally { if(version===emailVersion) {sending=false;refreshPreview();} }
  };
  $('#close-admin-account').onclick=()=>details.close();
  $('#close-admin-email').onclick=()=>email.close();
  for(const button of root.querySelectorAll('[data-customer-email]')) button.onclick=()=>
    openEmail(button.dataset.customerEmail,button.dataset.emailContext,button.dataset.emailKind);
  for(const button of root.querySelectorAll('[data-account-detail]')) button.onclick=async()=>{
    const box=$('#admin-account-body'), id=button.dataset.accountDetail, version=++detailVersion;
    box.innerHTML=note('Loading account…'); fromDetails.hidden=true;details.showModal();
    try {
      const {account,orders,trial,invoices,chatRecords}=await api('/api/admin/account?user='+encodeURIComponent(id));
      if(version!==detailVersion || !details.open || !details.isConnected) return;
      box.innerHTML='<section class="stack"><h3>'+safe(account.name)+'</h3><p>'+safe(account.email)+' · '+refCode(account.reference)
        +' · '+safe(account.role)+'</p><p class="muted">Joined '+safe(day(account.created_at))+' · '+safe(chatRecords)+' chat messages</p></section>'
        +'<section><h3>Trial</h3>'+(trial?'<p>'+status(trial.status)+' '+safe(trial.plan_name || trial.device)+' · '+safe(countryName(trial.country))
          +(trial.expires_at?' · Ends '+safe(day(trial.expires_at)):'')+'</p>':note('No trial requested.'))+'</section>'
        +'<section><h3>Recent orders</h3>'+(orders.length?table(['Order','Pass','Total','Status','End'],orders.map(order=>
          cells(refCode(order.reference),safe(order.plan_name),safe(toMoney(order.amount)),status(order.status),order.expires_at?safe(day(order.expires_at)):'—')).join('')):note('No orders.'))
        +'</section><section><h3>Recent invoices</h3>'+(invoices.length?table(['Invoice','Pass','Quote','Status'],invoices.map(row=>
          cells(refCode(row.id),safe(row.plan_name),safe(toMoney(row.amount)),safe(row.status))).join('')):note('No invoice requests.'))+'</section>';
      if(account.role==='customer') {
        fromDetails.hidden=false;
        fromDetails.onclick=()=>openEmail(account.id);
      }
    } catch(error) { if(version===detailVersion && details.open) box.innerHTML=note(error.message); }
  };
}
function couponEditor(coupon) {
  const ends=coupon?.expires_at ? new Date(new Date(coupon.expires_at).valueOf()-86400000).toISOString().slice(0,10) : '';
  return '<form class="panel stack coupon-editor"><h3>'+safe(coupon?.code || 'Create a coupon')+'</h3>'
    +'<label>Code<input name="code" value="'+safe(coupon?.code)+'" maxlength="32" minlength="3" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{2,31}" '+(coupon?'readonly':'')+' required></label>'
    +'<label>Discount (%)<input name="percent" type="number" min="1" max="90" value="'+safe(coupon?.percent)+'" required></label>'
    +'<label>Last valid day (UTC)<input name="expiry" type="date" value="'+safe(ends)+'"></label>'
    +'<label class="check-label"><input name="enabled" type="checkbox" '+(!coupon || coupon.enabled?'checked':'')+'>Enabled</label>'
    +(coupon?'<p class="muted">Paid uses: '+safe(coupon.redeemed)+'</p>':'')
    +result+'<button class="button button-outline" type="submit">'+(coupon?'Save coupon':'Create coupon')+'</button></form>';
}
function adminThreadItems(threads) {
  return threads.length?threads.map(thread=>'<button class="thread-item" type="button" data-thread="'+safe(thread.id)+'" aria-pressed="'
    +(activeThread===thread.id)+'"><strong>'+safe(thread.name)+'</strong><small>'+safe(thread.email || 'Store visitor')+'</small>'
    +(thread.handoff?'<small class="handoff-marker">Agent requested</small>':'')+'<small>'+safe(thread.body)+'</small></button>').join('')
    :note('No support messages yet.');
}
function adminInbox() {
  return '<div class="portal-grid inbox-grid"><aside class="panel stack"><h2>Conversations</h2><div class="stack" id="staff-thread-list">'
    +adminThreadItems(admin.threads)+'</div>'
    +'</aside><section class="panel"><h2>Support chat</h2><div class="chat-messages" id="staff-messages" role="log" aria-live="polite">'
    +note('Select a conversation.')+'</div><p id="staff-typing" class="chat-typing" role="status" hidden>'
    +'<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>Visitor is typing…</p>'
    +'<form hidden class="chat-compose" id="staff-chat"><label class="sr-only" for="reply">Reply</label>'
    +'<input id="reply" name="message" maxlength="1000" required placeholder="Write a reply…"><button class="button button-small" type="submit">Send</button>'
    +result+'</form></section></div>';
}
function adminOverview() {
  const {pendingTrials,openChats,openInvoices,orderActivity}=admin.overview;
  const totals=new Map(orderActivity.map(item=>[item.day,item.total]));
  const today=new Date().toISOString().slice(0,10);
  const baseline=new Date(today+'T00:00:00Z').valueOf();
  const points=Array.from({length:14},(_,index)=>{
    const date=new Date(baseline-(13-index)*86400000).toISOString().slice(0,10);
    return [date,totals.get(date) || 0];
  });
  const max=Math.max(1,...points.map(point=>point[1]));
  const summary=points.reduce((count,point)=>count+point[1],0);
  const line=points.map((point,index)=>(12+index*27)+','+(105-83*point[1]/max).toFixed(1)).join(' ');
  const cards=[
    ['Orders awaiting activation',admin.stats.waiting,'Orders'],
    ['Trial requests to review',pendingTrials,'Trials'],
    ['Conversations awaiting reply',openChats,'Support'],
    ['Invoice requests to review',openInvoices,'Invoices'],
  ];
  return '<div class="admin-overview stack"><section class="panel stack"><div class="order-head"><h2>Action queue</h2><small class="muted">Live from your workspace</small></div>'
    +'<div class="admin-action-grid">'+cards.map(([title,value,tab])=>'<button type="button" class="admin-action-card" data-admin-tab="'+safe(tab)+'"><strong>'+safe(value)
      +'</strong><span>'+safe(title)+'</span></button>').join('')+'</div></section><section class="panel stack"><div class="order-head"><h2>Order activity</h2><strong>'+safe(summary)+' in 14 days</strong></div>'
    +(summary?'<svg class="activity-chart" viewBox="0 0 375 116" aria-hidden="true"><path d="M12 22h351M12 64h351M12 105h351"/><polyline points="'+line+'"/></svg>'
      :note('No payment orders in the last 14 days.'))
    +'<details><summary>Daily order counts (UTC)</summary>'+table(['Date','Orders'],points.map(([date,count])=>cells(safe(date),safe(count))).join(''))+'</details></section></div>';
}
let threadRequest=null;
const staffReadThrough=new Map(), staffReadPending=new Set();
async function confirmStaffRead() {
  const thread=activeThread, list=$('#staff-messages');
  if(!thread || !list || list.dataset.thread!==thread || activeTab!=='Support' || document.hidden || staffReadPending.has(thread)) return;
  const viewport=list.getBoundingClientRect(), lastSeen=staffReadThrough.get(thread) || 0;
  const visible=[...list.querySelectorAll('[data-chat-read-id]')].findLast(bubble=>{
    const bounds=bubble.getBoundingClientRect();
    return Number(bubble.dataset.chatReadId)>lastSeen && bounds.top<viewport.bottom && bounds.bottom>viewport.top;
  });
  if(!visible) return;
  const seen=Number(visible.dataset.chatReadId);
  staffReadPending.add(thread);
  try {
    await api('/api/admin/chat?thread='+encodeURIComponent(thread),{seen});
    staffReadThrough.set(thread,seen);
  } catch { /* Retry when the conversation refreshes. */ }
  finally { staffReadPending.delete(thread); }
}
async function syncThread() {
  if(!activeThread || activeTab!=='Support' || document.hidden) return;
  const thread=activeThread, list=$('#staff-messages'), path='/api/admin/chat?thread='+encodeURIComponent(thread);
  if(!list || (threadRequest?.thread===thread && threadRequest.list===list)) return;
  const request={thread,list};
  threadRequest=request;
  try {
    const {messages,visitorTyping}=await api(path);
    if(threadRequest!==request || thread!==activeThread || activeTab!=='Support' || !list.isConnected || document.hidden) return;
    const key=thread+':'+messages.map(msg=>msg.id+':'+Number(msg.read===true)).join(',');
    if(key!==messagesKey) {
      const scrollTop=list.scrollTop, atBottom=list.dataset.thread!==thread || list.scrollHeight-scrollTop-list.clientHeight<24;
      messagesKey=key;
      list.dataset.thread=thread;
      list.innerHTML=messages.map(msg=>{
        const own=msg.sender==='staff';
        const status=label(msg.read?'chatMessageRead':'chatMessageSent');
        const receipt=own && msg.name==='StreamHarbor Support'?'<span class="chat-receipt'+(msg.read?' read':'')+'" title="'+status
          +'"><span aria-hidden="true">'+(msg.read?'✓✓':'✓')+'</span><span class="sr-only">'+status+'</span></span>':'';
        return '<div class="bubble '+(own?'visitor':'staff')+'"'+(!own?' data-chat-read-id="'+safe(msg.id)+'"':'')+'><small>'
          +safe(msg.name)+'</small>'+safe(msg.body)+receipt+'</div>';
      }).join('');
      list.scrollTop=atBottom?list.scrollHeight:scrollTop;
    }
    $('#staff-typing').hidden=!visitorTyping;
    $('#staff-chat').hidden=false;
    confirmStaffRead();
  } catch(error) {
    if(threadRequest===request && thread===activeThread && activeTab==='Support' && list.isConnected && list.dataset.thread!==thread) list.innerHTML=note(error.message);
  } finally { if(threadRequest===request) threadRequest=null; }
}
async function staff() {
  if(!boot.user) return authBox();
  if(boot.user.role==='customer') {
    root.innerHTML=title('Staff access required','STREAMHARBOR TV')+note('This account does not have access to the admin workspace.');
    return;
  }
  const tabs=['Overview','Orders','Trials','Invoices','Support',...(boot.user.role==='owner'
    ?['Reviews','Plans','Site Content','Coupons','Accounts','Settings','Integrations','Email','Audit']:[])];
  if(!tabs.includes(activeTab)) activeTab='Overview';
  const version=++adminRenderVersion;
  const params=new URLSearchParams({section:activeTab});
  if(billingLookup && ['Orders','Invoices'].includes(activeTab)) params.set('reference',billingLookup);
  if(Object.hasOwn(listPages,activeTab)) params.set('page',listPages[activeTab]);
  if(activeTab==='Accounts') {
    params.set('q',accountLookup);params.set('filter',accountFilter);params.set('page',accountPage);
  }
  clearInterval(threadTimer);messagesKey=undefined;
  root.setAttribute('aria-busy','true');
  let response;
  try { response=await api('/api/admin?'+params); }
  catch(error) { if(version===adminRenderVersion) throw error; return; }
  finally { if(version===adminRenderVersion) root.removeAttribute('aria-busy'); }
  if(version!==adminRenderVersion) return;
  admin=response;
  const owner=admin.user.role==='owner';
  const stats=activeTab==='Overview'?[['Customers',admin.stats.customers],['Awaiting pass',admin.stats.waiting],['Active passes',admin.stats.active],
    ['Active trials',admin.overview.activeTrials],['Chat records',admin.overview.chatRecords],['Recorded revenue',toMoney(admin.stats.collected)]]:[];
  const content={
    Overview:adminOverview,
    Orders:adminOrders,
    Trials:adminTrials,
    Invoices:adminInvoices,
    Support:adminInbox,
    Plans:()=>'<div class="admin-plans">'+planEdit()+admin.plans.map(planEdit).join('')+'</div>',
    Reviews:()=>'<section class="panel stack"><div class="order-head"><div><h2>Customer reviews</h2>'
      +'<p class="muted">Reviews stay private until approved. Hiding a review removes it from the homepage.</p></div>'
      +'<button type="button" id="review-queue-refresh" class="button button-small button-outline">Refresh reviews</button></div>'
      +'<p id="review-queue-status" role="status" class="status-text"></p><div id="review-queue" class="admin-review-list"></div></section>',
    Settings:supportSettings,
    'Site Content':storefrontSettings,
    Integrations:()=>'<section class="panel stack"><div class="order-head"><div><h2>Integration status</h2>'
      +'<p class="muted">Connection checks never send email, create payments or expose credentials.</p></div>'
      +'<button class="button button-outline button-small" id="refresh-integrations" type="button">Check connections</button></div>'
      +'<div class="integration-grid" id="integration-cards" aria-live="polite"><p class="notice">Checking connections…</p></div></section>',
    Coupons:()=>'<div class="admin-coupons">'+couponEditor()+admin.coupons.map(couponEditor).join('')+'</div>',
    Accounts:adminUsers,
    Email:adminEmail,
    Audit:()=>'<div class="panel"><h2>Audit log</h2>'+(admin.audit.length?table(['Staff account','Action','Record','Date'],admin.audit.map(entry=>
      cells(safe(entry.actor),safe(entry.action),safe(entry.subject),safe(day(entry.created_at)))).join('')):note('No admin changes have been recorded.'))+'</div>',
  };
  root.innerHTML=title('Admin workspace','STREAMHARBOR OPERATIONS','Signed in as '+admin.user.email+' · '+admin.user.role)
    +(stats.length?'<div class="stats">'+stats.map(([key,value])=>'<article class="stat"><span>'+safe(key)+'</span><strong>'+safe(value)+'</strong></article>').join('')+'</div>':'')
    +'<div class="admin-layout"><nav class="portal-tabs admin-nav" aria-label="Admin sections">'+tabs.map(tab=>'<button type="button" data-admin-tab="'+safe(tab)+'" aria-pressed="'
      +(tab===activeTab)+'">'+safe(tab==='Accounts'?'All users':tab)+'</button>').join('')
    +'<button type="button" id="refresh-admin">Refresh</button></nav><section class="admin-content">'+content[activeTab]()+'</section></div>'
    +(owner&&['Accounts','Orders','Trials'].includes(activeTab)?accountDialogs():'');
  for(const button of document.querySelectorAll('[data-admin-tab]')) button.onclick=()=>{activeTab=button.dataset.adminTab;staff().catch(showFatal);};
  $('#refresh-admin').onclick=()=>staff().catch(showFatal);
  onSubmit('#admin-account-search',async values=>{
    accountLookup=String(values.get('q')).trim();accountFilter=String(values.get('filter'));accountPage=1;
    await staff();
    $('#admin-account-search [name=q]')?.focus({preventScroll:true});
  });
  for(const button of root.querySelectorAll('[data-account-page]')) button.onclick=()=>{
    accountPage=Number(button.dataset.accountPage);staff().catch(showFatal);
  };
  for(const button of root.querySelectorAll('[data-record-page]')) button.onclick=()=>{
    listPages[activeTab]=Number(button.dataset.recordPage);staff().catch(showFatal);
  };
  onSubmit('#admin-email-settings',async(values,form)=>{
    const enabled=Object.fromEntries(admin.notificationEvents.map(event=>[event.id,values.has(event.id)]));
    const {settings}=await api('/api/admin/mail/settings',{enabled,renewalDays:Number(values.get('renewalDays'))});
    admin.notificationSettings=settings;feedback(form,'Email settings saved.',true);
  });
  bindAccountDialogs();
  onSubmit('#billing-search',async values=>{
    billingLookup=String(values.get('reference')).trim();
    listPages.Orders=listPages.Invoices=1;
    await staff();$('#billing-reference')?.focus({preventScroll:true});
  });
  const clearBillingSearch=$('#clear-billing-search');
  if(clearBillingSearch) clearBillingSearch.onclick=()=>{
    const form=$('#billing-search');
    billingLookup='';listPages.Orders=listPages.Invoices=1;
    staff().then(()=>$('#billing-reference')?.focus({preventScroll:true})).catch(error=>feedback(form,error.message));
  };
  onSubmit('#store-support-settings',async(values,form)=>{
    const saved=await api('/api/admin/settings',{whatsappNumber:values.get('whatsappNumber'),supportEmail:values.get('supportEmail'),
      whatsappEnabled:values.has('whatsappEnabled'),invoiceEnabled:values.has('invoiceEnabled'),autoAnswers:values.has('autoAnswers'),
      trialEnabled:values.has('trialEnabled'),trialHours:Number(values.get('trialHours')),regionCodes:values.get('regionCodes')});
    admin.settings=saved.settings;
    boot.trialEnabled=saved.settings.trialEnabled;
    form.elements.regionCodes.value=saved.settings.regionCodes;
    form.elements.whatsappNumber.value=saved.settings.whatsappNumber?'+'+saved.settings.whatsappNumber:'';
    form.elements.supportEmail.value=saved.settings.supportEmail;
    mountStoreMenu(boot.user,boot.trialEnabled);
    feedback(form,'Store settings saved. Refresh the storefront to see them.',true);
  });
  onSubmit('#storefront-settings',async(values,form)=>{
    const {storefront}=await api('/api/admin/storefront',Object.fromEntries(values));
    admin.settings.storefront=storefront;
    for(const [key,value] of Object.entries(storefront)) form.elements[key].value=value;
    feedback(form,'Site content saved. Refresh the storefront to see it.',true);
  });
  for(const button of document.querySelectorAll('[data-invoice]')) button.onclick=()=>{
    const invoice=admin.invoices.find(row=>row.id===button.dataset.invoice), form=$('#invoice-review-form');
    form.elements.id.value=invoice.id;form.elements.status.value=invoice.status;form.elements.note.value=invoice.staff_note;
    $('#invoice-review-meta').textContent=invoice.id+' · '+invoice.plan_name+' · '+invoice.country+' · '+toMoney(invoice.amount);
    feedback(form,'');$('#invoice-review').showModal();
  };
  if($('#invoice-review-cancel')) $('#invoice-review-cancel').onclick=()=>$('#invoice-review').close();
  if($('#invoice-record-paid')) $('#invoice-record-paid').onclick=async event=>{
    const form=$('#invoice-review-form'), button=event.currentTarget;
    if(!confirm('Confirm you have received this payment outside the website. This creates a paid order.')) return;
    button.disabled=true;
    try {
      const receipt=await api('/api/admin/invoice/paid',{id:form.elements.id.value,received:true});
      $('#invoice-review').close();billingLookup=receipt.reference || receipt.orderId;listPages.Orders=listPages.Invoices=1;activeTab='Orders';await staff();
    }
    catch(error) { feedback(form,error.message); }
    finally { button.disabled=false; }
  };
  onSubmit('#invoice-review-form',async values=>{await api('/api/admin/invoice',Object.fromEntries(values));$('#invoice-review').close();await staff();});
  for(const button of document.querySelectorAll('[data-activate]')) button.onclick=()=>{
    $('#activate-form [name=id]').value=button.dataset.activate;$('#activation-dialog').showModal();
  };
  if($('#cancel-activate')) $('#cancel-activate').onclick=()=>$('#activation-dialog').close();
  for(const button of document.querySelectorAll('[data-trial]')) button.onclick=()=>{
    $('#trial-review-form [name=id]').value=button.dataset.trial;$('#trial-review').showModal();
  };
  if($('#close-trial-review')) $('#close-trial-review').onclick=()=>$('#trial-review').close();
  onSubmit('#trial-review-form',async values=>{
    await api('/api/admin/trial',Object.fromEntries(values));$('#trial-review').close();await staff();
  });
  onSubmit('#activate-form',async values=>{await api('/api/admin/activate',Object.fromEntries(values));$('#activation-dialog').close();await staff();});
  for(const button of document.querySelectorAll('[data-refund]')) button.onclick=async()=>{
    const offline=admin.orders.find(order=>order.id===button.dataset.refund)?.mode==='support-invoice';
    if(refundsInProgress || !confirm(offline?'Confirm you already sent the refund offline. This removes account access.':'Refund this order and remove account access?')) return;
    refundsInProgress=true;button.disabled=true;
    try { await api('/api/admin/refund',{id:button.dataset.refund,refundedOffline:offline});await staff(); }
    catch(error) { $('#order-error').textContent=error.message; }
    finally { refundsInProgress=false;button.disabled=false; }
  };
  for(const form of document.querySelectorAll('.plan-edit')) {
    form.onsubmit=async(event)=>{
      event.preventDefault();
      const values=new FormData(form);event.submitter.disabled=true;
      try {
        await api('/api/admin/plan',{id:form.dataset.id || null,name:values.get('name'),months:Number(values.get('months')),amount:Math.round(Number(values.get('amount'))*100),
          connections:Number(values.get('connections')),enabled:values.has('enabled')});
        if(form.dataset.id) feedback(form,'Plan saved.',true);else await staff();
      } catch(error) { feedback(form,error.message); }
      finally { event.submitter.disabled=false; }
    };
  }
  for(const form of document.querySelectorAll('.coupon-editor')) form.onsubmit=async(event)=>{
    event.preventDefault();
    const values=new FormData(form), button=event.submitter;
    button.disabled=true;feedback(form,'');
    try {
      await api('/api/admin/coupon',{code:values.get('code'),percent:Number(values.get('percent')),expiry:values.get('expiry'),enabled:values.has('enabled')});
      if(!form.elements.code.readOnly) await staff(); else feedback(form,'Coupon saved.',true);
    } catch(error) { feedback(form,error.message); }
    finally { button.disabled=false; }
  };
  for(const button of document.querySelectorAll('[data-role]')) button.onclick=async()=>{
    const person=admin.users.find(item=>item.id===button.dataset.role);
    if(!person || !confirm('Change staff permissions for '+person.email+'?')) return;
    button.disabled=true;
    try { await api('/api/admin/role',{id:person.id,role:person.role==='support'?'customer':'support'});await staff(); }
    catch(error) { $('#user-error').textContent=error.message;button.disabled=false; }
  };
  if(activeTab==='Support'){
    let lastTyping=0, typingThread=null, queuePoll=0, loadingQueue=false;
    const inbox=$('#staff-thread-list');
    const list=$('#staff-messages'), form=$('#staff-chat');
    list.addEventListener('scroll',confirmStaffRead,{passive:true});
    const sendTyping=(active)=>{
      const thread=active?activeThread:typingThread;
      const now=Date.now();
      if(!thread || (active && (document.hidden || (thread===typingThread && now-lastTyping<2800)))) return;
      typingThread=active?thread:null;
      lastTyping=active?now:0;
      api('/api/admin/chat?thread='+encodeURIComponent(thread),{typing:active}).catch(()=>{});
    };
    inbox.onclick=event=>{
      const button=event.target.closest('[data-thread]');
      if(!button || activeThread===button.dataset.thread) return;
      sendTyping(false);
      activeThread=button.dataset.thread;messagesKey=undefined;
      delete list.dataset.thread;
      list.innerHTML=note('Loading conversation…');
      form.reset();form.hidden=true;$('#staff-typing').hidden=true;
      for(const peer of inbox.querySelectorAll('[data-thread]')) peer.setAttribute('aria-pressed',String(peer===button));
      syncThread();
    };
    async function syncQueue(){
      if(loadingQueue || !inbox.isConnected || document.hidden) return;
      loadingQueue=true;
      try {
        const {threads}=await api('/api/admin/chat/queue');
        if(!inbox.isConnected || JSON.stringify(threads)===JSON.stringify(admin.threads)) return;
        const focused=inbox.contains(document.activeElement)?document.activeElement.dataset.thread:null;
        admin.threads=threads;inbox.innerHTML=adminThreadItems(threads);
        if(focused) inbox.querySelector('[data-thread="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
      } catch { /* Keep the last available inbox; retry on the next poll. */ }
      finally { loadingQueue=false; }
    }
    onSubmit('#staff-chat',async(values,form)=>{
      const thread=activeThread;
      if(!thread || list.dataset.thread!==thread) return;
      await api('/api/admin/chat?thread='+encodeURIComponent(thread),{message:values.get('message')});
      if(thread!==activeThread || !form.isConnected) return;
      form.reset();sendTyping(false);await syncThread();
    });
    $('#reply').oninput=event=>sendTyping(Boolean(event.target.value.trim()));
    $('#reply').onblur=()=>sendTyping(false);
    await syncThread();
    threadTimer=setInterval(()=>{syncThread();if(++queuePoll%3===0) syncQueue();},2500);
  }
  if(activeTab==='Reviews'){
    const panel=$('#review-queue'), refresh=$('#review-queue-refresh'), feedback=$('#review-queue-status');
    async function listReviews(){
      refresh.disabled=true;
      try {
        const {reviews}=await api('/api/admin/reviews');
        if(!panel.isConnected) return;
        panel.innerHTML=reviews.length?reviews.map(review=>'<article class="integration-card"><div><h3>'+safe(review.display_name)
          +'</h3><span class="status-pill '+(review.state==='published'?'good':review.state==='pending'?'warn':'')+'">'+safe(review.state)+'</span></div>'
          +'<p><b>'+review.rating+'/5</b> · '+safe(day(review.updated_at))+'</p><p class="review-quote">'+safe(review.body)+'</p><div class="portal-links">'
          +(review.state==='published'?'':tinyButton('Publish','publish-review',review.id))
          +(review.state==='hidden'?'':tinyButton('Hide','hide-review',review.id))+'</div></article>').join(''):note('No customer reviews yet.');
        for (const button of panel.querySelectorAll('[data-publish-review],[data-hide-review]')) button.onclick=async()=>{
          const id=button.dataset.publishReview || button.dataset.hideReview;
          const revision=reviews.find(review=>review.id===id).revision;
          button.disabled=true;
          feedback.textContent='';
          try {
            await api('/api/admin/reviews',{id,revision,state:button.dataset.publishReview?'published':'hidden'});
            feedback.textContent=button.dataset.publishReview?'Review published.':'Review hidden.';
            await listReviews();
          } catch(error) { feedback.textContent=error.message; }
          finally { button.disabled=false; }
        };
      } catch(error) { if(panel.isConnected) feedback.textContent=error.message; }
      finally { refresh.disabled=false; }
    }
    refresh.onclick=listReviews;
    await listReviews();
  }
  if(activeTab==='Integrations'){
    const cards=$('#integration-cards'), refresh=$('#refresh-integrations');
    async function statusCheck() {
      refresh.disabled=true;
      try {
        const {checks}=await api('/api/admin/integrations');
        if(!cards.isConnected) return;
        const stateNames={connected:'Connected',configured:'Configured',unconfigured:'Not configured',unavailable:'Check failed'};
        cards.innerHTML=checks.map(check=>'<article class="integration-card"><div><h3>'+safe(check.label)+'</h3>'
          +'<span class="status-pill '+(({connected:'good',configured:'warn',unavailable:'bad'})[check.state] || '')+'">'+safe(stateNames[check.state])+'</span></div>'
          +'<p>'+safe(check.detail)+'</p>'+(check.url?'<a href="'+safe(check.url)+'" target="_blank" rel="noopener noreferrer">Open ↗</a>':'')+'</article>').join('');
      } catch (error) { if(cards.isConnected) cards.innerHTML=note(error.message); }
      finally { refresh.disabled=false; }
    }
    refresh.onclick=statusCheck;
    await statusCheck();
  }
}
async function render() {
  translate();
  mountStoreMenu(boot?.user,boot?.trialEnabled);
  if(boot && locationPath!=='/tv/admin') mountWhatsApp(receiptView || (locationPath==='/account' && boot.user)?'':boot.whatsapp);
  clearTimeout(orderTimer);
  updateCart();
  const pageKey=policyKey || ({'/checkout':'prepareInvoice','/tv/admin':'admin','/trial':'freeTrial','/regions':'regionLineup','/help':'helpGuides',
    '/order-confirmation':receiptView?'receiptTitle':'orderConfirmation'})[locationPath] || sitePageTitles[locationPath] || 'myAccount';
  document.title=publicTitle && currentLanguage()==='en'?publicTitle:(pageKey==='admin'?'Admin workspace':t(pageKey))+' · StreamHarbor TV';
  $('#logout').hidden=!boot?.user;
  if(policyKey) return;
  if(locationPath==='/checkout') checkout();
  else if(locationPath==='/tv/admin') await staff();
  else if(locationPath==='/trial') await trialPage();
  else if(locationPath==='/regions') regionsPage();
  else if(locationPath==='/help') helpPage();
  else if(locationPath==='/order-confirmation') await confirmationPage();
  else if(Object.hasOwn(sitePageTitles,locationPath)) renderSitePage(root,locationPath,boot,selectedCountry);
  else await account();
}
$('#logout').onclick=async()=>{try{await api('/api/logout',{});location.assign('/');}catch(error){showFatal(error);}};
if(policyKey) await render();
else mountStoreMenu();
try { boot=await api('/api/bootstrap');setTrialHours(boot.trialHours);selectedCountry=preferredCountry(boot.regions);await render();if(locationPath==='/checkout' && boot.invoiceAssistance) loadRegionRate(); } catch(error) { showFatal(error); }
