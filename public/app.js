import { api, t, translate, setLanguage, currentLanguage, languagePreference, toMoney, duration, streams, planName, safe, preferredCountry, regionRate, estimate, setTrialHours } from './i18n.js';
import { cartPass, setCart, updateCart, whatsappHref } from './site-pages.js';
import { mountWhatsApp } from './whatsapp.js';
import { mountStoreMenu } from './store-menu.js';

const $ = (selector) => document.querySelector(selector);
const icon = (name) => '<svg aria-hidden="true" class="icon"><use href="#i-'+name+'"/></svg>';
let plans, user, whatsapp='', channelCount=0, planError=false, priceMode='total', localQuote=null, regions=[], requestedCountry='', rateVersion=0;
const scenes=[
  ['arena','featureSport','sportLine1','sportLine2','sportHero'],
  ['cinema','featureFilm','filmLine1','filmLine2','filmHero'],
  ['city','featureWorld','worldLine1','worldLine2','worldHero'],
  ['tv','featureTV','tvLine1','tvLine2','tvHero'],
  ['desert','featureDocs','docsLine1','docsLine2','docsHero'],
  ['culture','featureCulture','cultureLine1','cultureLine2','cultureHero'],
];
const billboard=$('.billboard');
let sceneIndex=0;
let sceneMotion;
function setScene(index) {
  const previous=sceneIndex;
  sceneIndex=(index+scenes.length)%scenes.length;
  const [asset,...keys]=scenes[sceneIndex];
  const selectors=['#feature-kicker','#feature-line1','#feature-line2','#feature-copy'];
  selectors.forEach((selector,i)=>{
    $(selector).dataset.t=keys[i];
    $(selector).textContent=t(keys[i]);
  });
  const image=$('#feature-art');
  const arena=asset==='arena';
  const src=arena?'/media/arena-hero-v1.webp':'/media/'+asset+'.webp';
  if (image.getAttribute('src')!==src) {
    $('#feature-art-mobile').srcset=arena?'/media/arena-mobile-v1.webp':src;
    image.src=src;
  }
  if(previous!==sceneIndex && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sceneMotion?.cancel();
    sceneMotion=$('.feature-text').animate([{opacity:.56,transform:'translateY(8px)'},{opacity:1,transform:'none'}],
      {duration:260,easing:'ease-out'});
  }
  billboard.dataset.scene=String(sceneIndex);
  $('#feature-number').textContent=String(sceneIndex+1).padStart(2,'0');
  $('#feature-total').textContent=String(scenes.length).padStart(2,'0');
  for (const button of document.querySelectorAll('[data-scene-button]')) button.setAttribute('aria-pressed',String(Number(button.dataset.sceneButton)===sceneIndex));
}
$('#feature-prev').onclick=()=>setScene(sceneIndex-1);
$('#feature-next').onclick=()=>setScene(sceneIndex+1);
for(const button of document.querySelectorAll('[data-scene-button]')) button.onclick=()=>{
  setScene(Number(button.dataset.sceneButton));
  const heading=$('#headline');
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  billboard.scrollIntoView({block:'start'});
};
const guidanceByDevice={smart:'guideSmart',fire:'guideFire',mobile:'guideMobile',desktop:'guideDesktop'};
const guideLinks={smart:'/help#smart',fire:'/help#fire',mobile:'/devices',desktop:'/help#desktop'};
const picker=$('#device-picker');
function setDevice(value) {
  if(!Object.hasOwn(guidanceByDevice,value)) return;
  picker.value=value;
  $('#device-guidance').dataset.t=guidanceByDevice[value];
  $('#device-guidance').textContent=t(guidanceByDevice[value]);
  $('#selected-device-guide').href=guideLinks[value];
}
picker.onchange=()=>setDevice(picker.value);
for(const link of document.querySelectorAll('[data-device-jump]')) link.onclick=()=>setDevice(link.dataset.deviceJump);
for(const button of document.querySelectorAll('[data-price-mode]')) button.onclick=()=>{
  priceMode=button.dataset.priceMode;
  for(const other of document.querySelectorAll('[data-price-mode]')) other.setAttribute('aria-pressed',String(other===button));
  renderPlans();
};
$('#compare-link').onclick=()=>{ $('#comparison').open=true; };
function compareTable(featured) {
  $('#comparison').hidden=plans.length<2;
  $('#compare-link').hidden=plans.length<2;
  if(plans.length<2) return;
  const rows=[
    ['totalPrice',plan=>toMoney(plan.amount)],
    ['monthlyRate',plan=>toMoney(plan.amount/plan.months)],
    ['passLength',plan=>duration(plan.months)],
    ['screenCount',plan=>String(plan.connections)],
    ['renews',()=>t('no')],
  ];
  const column=(plan)=>plan.id===featured?' class="value-column"':'';
  $('#comparison-table').innerHTML='<table class="data-table"><thead><tr><th scope="col">'+safe(t('features'))+'</th>'
    +plans.map(plan=>'<th scope="col"'+column(plan)+'>'+safe(planName(plan))+'</th>').join('')
    +'</tr></thead><tbody>'+rows.map(([label,value])=>'<tr><th scope="row">'+safe(t(label))+'</th>'
      +plans.map(plan=>'<td'+column(plan)+'>'+safe(value(plan))+'</td>').join('')+'</tr>').join('')
    +'</tbody></table>';
}
const planDialog=$('#plan-dialog');
const planGrid=$('#plan-grid');
function openPlan(id) {
  const plan=plans?.find(item=>item.id===id);
  if(!plan || planDialog.open) return;
  $('#plan-details').innerHTML='<p class="eyebrow plan-length">'+safe(duration(plan.months))+'</p><h2 id="plan-dialog-heading">'+safe(planName(plan))+'</h2>'
    +'<div class="price-summary"><span>'+safe(t('dueToday'))+'</span><strong>'+safe(toMoney(plan.amount))+'</strong></div>'
    +(estimate(plan.amount,localQuote)?'<p class="local-amount">'+safe(t('approxPrice')+' '+estimate(plan.amount,localQuote))+'</p>':'')
    +'<ul class="plan-features">'+[streams(plan.connections),t('guide'),t('noAutoRenew'),t('couponAtCheckout')].map(value=>'<li>'+icon('check')+safe(value)+'</li>').join('')
    +'</ul><button class="button" type="button" id="add-cart-plan">'+safe(t(cartPass()&&cartPass()!==plan.id?'replaceCart':'addCart'))+icon('arrow')+'</button>'
    +'<a class="button button-outline plan-direct" href="/checkout?plan='+encodeURIComponent(plan.id)+'">'+safe(t('prepareInvoice'))+'</a>'
    +'<a class="member-link trial-link" href="/trial?plan='+encodeURIComponent(plan.id)+'">'+safe(t('planTrial'))+'</a>';
  $('#add-cart-plan').onclick=()=>{setCart(plan.id);location.assign('/cart');};
  planGrid.querySelector('[data-pass-card="'+CSS.escape(id)+'"]').classList.add('selected');
  planDialog.showModal();
}
planGrid.addEventListener('click',event=>{
  const card=event.target.closest('button[data-open-plan]')?.closest('[data-pass-card]');
  if(card) openPlan(card.dataset.passCard);
});
$('#plan-close').onclick=()=>planDialog.close();
planDialog.addEventListener('click',event=>{
  if(event.target!==planDialog) return;
  const r=planDialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) planDialog.close();
});
planDialog.addEventListener('close',()=>planGrid.querySelector('.selected')?.classList.remove('selected'));
function renderPlans() {
  if (!plans) { if (planError) $('#plan-grid').innerHTML='<p class="notice">'+safe(t('unavailable'))+'</p>'; return; }
  if (!plans.length) { $('#plan-grid').innerHTML='<p class="notice">'+safe(t('noPlans'))+'</p>'; return; }
  const featured = plans.length>1 ? plans.reduce((best, plan)=>plan.amount/plan.months<best.amount/best.months?plan:best).id : '';
  const baseline=plans.find(plan=>plan.months===1);
  $('#plan-grid').innerHTML=plans.map(plan=>{
    const best=plan.id===featured;
    const features=[streams(plan.connections), t('guide')];
    const price=toMoney(priceMode==='total'?plan.amount:plan.amount/plan.months);
    const savings=baseline ? Math.floor(100*(1-plan.amount/(baseline.amount*plan.months))) : 0;
    const terms=priceMode==='total' ? t('once') : '/ '+t('month')+' · '+toMoney(plan.amount)+' '+t('upfront');
    const converted=estimate(priceMode==='total'?plan.amount:plan.amount/plan.months,localQuote);
    return '<article class="plan'+(best?' featured':'')+'" data-pass-card="'+safe(plan.id)+'"><div class="plan-top"><p class="eyebrow">'+safe(duration(plan.months))+'</p>'
      +(best?'<span class="plan-badge">'+safe(t('lowRate'))+'</span>':'')+'</div><h3>'+safe(planName(plan))
      +'</h3><p class="amount">'+safe(price)+'</p>'+(converted?'<p class="local-amount">'+safe(t('approxPrice')+' '+converted)+'</p>':'')+'<p class="plan-desc">'+safe(terms)
      +'</p><ul class="plan-features">'+features.map(v=>'<li>'+icon('check')+safe(v)+'</li>').join('')
      +(savings>0?'<li class="plan-saving">'+icon('check')+safe(t('savings').replace('{percent}',String(savings)))+'</li>':'')
      +'</ul><button type="button" data-open-plan aria-haspopup="dialog" aria-label="'+safe(t('viewPlan')+' · '+planName(plan))+'" class="button'+(best?'':' button-outline')+'">'
      +safe(t('viewPlan'))+icon('arrow')+'</button><a class="member-link trial-link" href="/trial?plan='+encodeURIComponent(plan.id)+'">'+safe(t('planTrial'))+'</a></article>';
  }).join('');
  compareTable(featured);
}
function applyLanguage() {
  translate();
  mountWhatsApp(whatsapp);
  mountStoreMenu(user);
  for(const link of document.querySelectorAll('[data-account-link]')){
    link.dataset.t=user?'myAccount':'signIn';
    link.textContent=t(link.dataset.t);
  }
  $('#chat-message').placeholder=t('message');
  for(const link of document.querySelectorAll('[data-whatsapp]')) {
    const href=whatsappHref(whatsapp,t('waGreeting'));
    link.hidden=!href;if(href) link.href=href;else link.removeAttribute('href');
  }
  $('#chat-wa-toggle').hidden=!whatsappHref(whatsapp,t('waGreeting'));
  if(channelCount>0) $('#region-summary span').textContent=new Intl.NumberFormat(currentLanguage()).format(channelCount)+'+ '+t('channels');
  renderCountries();
  renderPlans();
  if ($('#chat-dialog').open) renderMessages(lastMessages,true);
}
function renderCountries() {
  const names=new Intl.DisplayNames([currentLanguage()],{type:'region'});
  $('#pricing-country').innerHTML='<option value="">'+safe(t('countryPick'))+'</option>'+regions.map(code=>'<option value="'+safe(code)+'" '+(code===requestedCountry?'selected':'')+'>'+safe(names.of(code))+'</option>').join('');
}
async function refreshRate() {
  const version=++rateVersion;
  localQuote=null;renderPlans();
  const result=await regionRate(requestedCountry);
  if(version===rateVersion) {localQuote=result;renderPlans();}
}
$('#pricing-country').onchange=event=>{
  requestedCountry=event.target.value;localStorage.setItem('streamharbor-country',requestedCountry);refreshRate();
};
$('#language').value=languagePreference();
$('#language').addEventListener('change',event=>{setLanguage(event.target.value);applyLanguage();});
$('#year').textContent=new Date().getFullYear();
let poll, replyTimer, lastMessages=[], messageSignature, reading=false, writing=false, writeVersion=0, lastSeen=0;
let chatState={}, waExpanded=false, feedbackId=null;
const dialog=$('#chat-dialog'), messages=$('#messages');
function chatView(mode) {
  const conversation=mode==='messages';
  $('#chat-topics').hidden=conversation;messages.hidden=!conversation;
  for(const button of document.querySelectorAll('[data-chat-view]')) button.setAttribute('aria-pressed',String(button.dataset.chatView===mode));
  paintChatControls();
  if(conversation) messages.scrollTop=messages.scrollHeight;
}
for(const button of document.querySelectorAll('[data-chat-view]')) button.onclick=()=>chatView(button.dataset.chatView);
const countBadge=$('#chat-unread'), chatButton=$('#chat-fab'), toast=$('#chat-toast');
let unreadCount=0, toastTimer, observedUnread=false;
function hideToast(){toast.hidden=true;clearTimeout(toastTimer);}
$('#dismiss-chat-toast').onclick=hideToast;
function paintUnread(count) {
  unreadCount=count;
  countBadge.hidden=count===0;
  countBadge.textContent=count>99?'99+':String(count);
  chatButton.setAttribute('aria-label',t('openChat')+(count?' · '+count+' '+t('unreadMessages'):''));
}
async function checkUnread() {
  if(document.hidden || dialog.open) return;
  try {
    const {unread:count}=await api('/api/chat/unread');
    if(observedUnread && count>unreadCount && !dialog.open) {
      toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(hideToast,11000);
    }
    observedUnread=true;paintUnread(count);
  } catch { /* Keep the last confirmed badge state. */ }
}
async function confirmRead(records) {
  const seen=records.findLast(message=>message.sender==='staff' && message.name==='StreamHarbor Support')?.id;
  if(!seen || seen<=lastSeen || !dialog.open || messages.hidden || document.hidden) return;
  try { const current=await api('/api/chat/read',{seen}); lastSeen=Math.max(lastSeen,seen);paintUnread(current.unread); }
  catch { /* Retry when the conversation refreshes. */ }
}
for(const chip of document.querySelectorAll('[data-chat-answer]')) chip.onclick=()=>{
  const output=$('#chat-quick-answer');
  const link=$('#chat-answer-link');
  output.dataset.t=chip.dataset.chatAnswer;output.textContent=t(output.dataset.t);
  link.href=chip.dataset.chatHref;link.dataset.t=chip.dataset.chatLink;link.textContent=t(link.dataset.t);
  $('#chat-answer-card').hidden=false;
  for(const peer of document.querySelectorAll('[data-chat-answer]')) peer.setAttribute('aria-pressed',String(peer===chip));
};
function renderMessages(records,force=false) {
  const signature=records.map(record=>record.id).join(',');
  lastMessages=records;
  if (!force && messageSignature===signature) return;
  messageSignature=signature;
  messages.innerHTML=records.length?records.map(record=>'<div class="bubble '+(record.sender==='visitor'?'visitor':'staff')
    +'"><small>'+safe(record.name)+'</small>'+safe(record.body)+(/^\/[a-z-]+(?:#[a-z-]+)?$/.test(record.href || '') && record.label
      ?'<a class="bubble-guide" href="'+safe(record.href)+'">'+safe(record.label)+'</a>':'')+'</div>').join(''):'<div class="bubble">'+safe(t('chatEmpty'))+'</div>';
  messages.scrollTop=messages.scrollHeight;
}
function paintChatControls() {
  const reply=lastMessages.at(-1);
  const feedback=reply?.can_resolve?reply:null;
  const id=feedback?.id ?? null;
  if (feedbackId!==id) {waExpanded=false;feedbackId=id;}
  const prefix=chatState.nextReplyIn!=null?'assistantTyping':'teamTyping';
  const typing=chatState.nextReplyIn!=null || chatState.staffTyping;
  const indicator=$('#chat-typing-label');
  indicator.dataset.t=prefix;
  indicator.textContent=t(prefix);
  $('#chat-typing').hidden=messages.hidden || !typing;
  const solved=feedback?.resolution==='solved', unresolved=feedback?.resolution==='unresolved';
  $('#chat-resolution').hidden=messages.hidden || !feedback || Boolean(chatState.handoffPending);
  $('#chat-resolution-label').hidden=solved || unresolved;
  $('#chat-vote').hidden=solved || unresolved;
  $('#chat-solved-result').hidden=!solved;
  $('#chat-escalation').hidden=!unresolved;
  const panel=waExpanded && unresolved && !messages.hidden;
  $('#chat-wa-toggle').setAttribute('aria-expanded',String(panel));
  $('#chat-wa-panel').hidden=!panel;
  for (const button of document.querySelectorAll('[data-chat-agent]')) {
    button.disabled=Boolean(chatState.handoffPending);
  }
}
function paintChat(response) {
  chatState=response;
  renderMessages(response.messages);
  paintChatControls();
  clearTimeout(replyTimer);
  if(dialog.open && response.nextReplyIn!=null) {
    replyTimer=setTimeout(refreshChat,Math.max(70,response.nextReplyIn+35));
  }
}
async function refreshChat() {
  if (!dialog.open || reading || writing || document.hidden) return;
  const version=writeVersion;
  reading=true;
  try {
    const response=await api('/api/chat');
    if(version!==writeVersion) return;
    paintChat(response);await confirmRead(lastMessages);
  }
  catch (error) { if(version===writeVersion) $('#chat-error').textContent=error.message; }
  finally { reading=false; }
}
async function writeChat(payload) {
  if(writing) return false;
  writing=true;writeVersion++;$('#chat-error').textContent='';
  try { paintChat(await api('/api/chat',{...payload,language:currentLanguage()}));return true; }
  catch(error) { $('#chat-error').textContent=error.message;return false; }
  finally { writing=false; }
}
for (const button of document.querySelectorAll('[data-chat-solved]')) button.onclick=async()=>{
  if(feedbackId==null) return;
  button.disabled=true;
  try {
    const solved=button.dataset.chatSolved==='yes';
    if(await writeChat({action:'feedback',replyId:feedbackId,solved}) && !solved) {
      $('#chat-escalation [data-chat-agent]').focus();
    }
  } finally {button.disabled=false;}
};
for (const button of document.querySelectorAll('[data-chat-agent]')) button.onclick=async()=>{
  chatView('messages');
  await writeChat({action:'agent'});
  $('#chat-message').focus();
};
$('#chat-wa-toggle').onclick=()=>{
  waExpanded=!waExpanded;
  paintChatControls();
  if(waExpanded) $('#chat-wa-panel a').focus();
};
for (const button of document.querySelectorAll('[data-chat-open]')) button.onclick=()=>{
  if (dialog.open) return;
  hideToast();chatView(unreadCount || lastMessages.length?'messages':'topics');
  dialog.showModal();renderMessages(lastMessages,true);refreshChat();poll=setInterval(refreshChat,3000);
};
$('#chat-close').onclick=()=>dialog.close();
dialog.addEventListener('click',event=>{
  if(event.target!==dialog) return;
  const bounds=dialog.getBoundingClientRect();
  if(event.clientX<bounds.left || event.clientX>bounds.right || event.clientY<bounds.top || event.clientY>bounds.bottom) dialog.close();
});
dialog.addEventListener('close',()=>{clearInterval(poll);clearTimeout(replyTimer);checkUnread();});
$('#chat-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const input=$('#chat-message'), button=event.currentTarget.querySelector('button');
  button.disabled=true;
  chatView('messages');
  try { if(await writeChat({message:input.value})) input.value='';input.focus(); }
  finally { button.disabled=false; }
});
const chatQuery=new URLSearchParams(location.search);
if(chatQuery.has('chat')){
  $('#chat-fab').click();
  const invoice=chatQuery.get('invoice') || '', order=chatQuery.get('order') || '';
  const draft=/^INV-[0-9A-F]{12}$/.test(invoice)?t('invoiceChatDraft')+' '+invoice
    :/^SH-ORD-[0-9A-F]{16}$/.test(order)?t('orderChatDraft')+' '+order:'';
  if(draft){
    chatView('messages');
    const input=$('#chat-message');
    input.value=draft;
    input.focus();
  }
}
applyLanguage();
updateCart();
setInterval(checkUnread,5000);
document.addEventListener('visibilitychange',checkUnread);
checkUnread();
$('#language').addEventListener('change',()=>paintUnread(unreadCount));
try {
  const boot=await api('/api/bootstrap');({plans,user,channelCount,regions,whatsapp}=boot);
  setTrialHours(boot.trialHours);
  requestedCountry=preferredCountry(regions);applyLanguage();paintUnread(unreadCount);await refreshRate();
}
catch { planError=true;renderPlans(); }
