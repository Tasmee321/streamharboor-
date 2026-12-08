import { currentLanguage, duration, estimate, planName, regionRate, safe, streams, t, toMoney } from './i18n.js';
import { deviceGuideNote } from './storefront-content.js';

export const cartKey='streamharbor-pass';
export const cartPass=()=>localStorage.getItem(cartKey) || '';
export function updateCart() {
  const filled=Boolean(cartPass());
  for(const badge of document.querySelectorAll('[data-cart-count]')) badge.hidden=!filled;
}
export function setCart(value) {
  if(value) localStorage.setItem(cartKey,value); else localStorage.removeItem(cartKey);
  updateCart();
}
window.addEventListener('storage',event=>{if(event.key===cartKey || event.key===null) updateCart();});

const clean=(key)=>safe(t(key));
export const whatsappHref=(number,message)=>/^[1-9][0-9]{7,14}$/.test(number || '') ?
  'https://wa.me/'+number+'?text='+encodeURIComponent(message) : '';
export function whatsappButton(number,message,key='whatsapp') {
  const href=whatsappHref(number,message);
  return href?'<a class="button whatsapp-button" href="'+safe(href)+'" target="_blank" rel="noopener noreferrer">'+clean(key)+'</a>':'';
}
const anchor=(path,key,outlined=false)=>'<a class="button'+(outlined?' button-outline':'')+'" href="'+safe(path)+'">'+clean(key)+'</a>';
const intro=(key,description,tag='STREAMHARBOR TV')=>'<div class="portal-top"><p class="eyebrow">'+safe(tag)+'</p><h1>'+clean(key)
  +'</h1>'+(description?'<p>'+safe(description)+'</p>':'')+'</div>';
const notes=(content)=>'<p class="notice">'+safe(content)+'</p>';
const features=['once','guide','noAutoRenew','couponAtCheckout'];
const trialOffer=(heading,outlined=false)=>'<div class="trial-strip"><div><h3>'+clean(heading)
  +'</h3><p>'+clean('trialTeaser')+'</p></div>'+anchor('/trial','requestTrial',outlined)+'</div>';
const setupLinks=[
  ['Android & Google TV','/help#android','guideAndroid','01'],
  ['Amazon Fire TV','/help#fire','guideFire','02'],
  ['Samsung, LG & Smart TVs','/help#smart','guideSmart','03'],
  ['iPhone, iPad & Apple TV','/help#ios','guideMobile','04'],
  ['Windows & macOS','/help#desktop','guideDesktop','05'],
];
export const sitePageTitles={
  '/plans':'navPlans','/devices':'devicesPage','/faq':'faqPage','/how-it-works':'howPage','/about':'aboutPage','/contact':'contactPage','/cart':'cart',
  '/billing':'billingGuide','/streaming-checklist':'checklistPage',
};
function tile(title,copy,href,linkKey,number,extra='') {
  return '<article class="panel detail-tile"><p class="eyebrow">'+safe(number)+'</p><h2>'+safe(title)+'</h2><p class="muted">'+safe(copy)
    +'</p>'+(extra?notes(extra):'')+anchor(href,linkKey,true)+'</article>';
}
function plansPage(root,boot,country) {
  const included=boot.invoiceAssistance?features:features.filter(key=>key!=='couponAtCheckout');
  root.innerHTML=intro('navPlans',t('pricingCopy'))+'<div class="pricing-tools"><span class="notice">'+clean('pricingFoot')+'</span>'
    +'<a href="/regions" class="checkout-return">'+clean('regionLineup')+'</a></div>'
    +(boot.invoiceAssistance?'':'<div class="trial-strip">'+notes(t('invoicesPaused'))+anchor('/?chat=1','chat',true)+'</div>')
    +(boot.plans.length?'<div class="plan-grid">'+boot.plans.map(plan=>'<article class="plan"><p class="eyebrow">'+safe(duration(plan.months))
      +'</p><h2>'+safe(planName(plan))+'</h2><p class="amount">'+safe(toMoney(plan.amount))+'</p><p class="local-amount" data-local-plan="'+safe(plan.id)+'" hidden></p>'
      +'<ul class="plan-features"><li>'+safe(streams(plan.connections))+'</li>'+included.map(key=>'<li>'+clean(key)+'</li>').join('')
      +'</ul>'+(boot.invoiceAssistance?'<button type="button" class="button" data-add-pass="'+safe(plan.id)+'">'+clean(cartPass()&&cartPass()!==plan.id?'replaceCart':'addCart')+'</button>':'')
      +(boot.trialEnabled?'<a class="member-link trial-link" href="/trial?plan='+encodeURIComponent(plan.id)+'">'+clean('planTrial')+'</a>':'')
      +'</article>').join('')+'</div>'
      :notes(t('noPlans')))
    +(boot.trialEnabled?trialOffer('freeTrial',true):'');
  for(const button of root.querySelectorAll('[data-add-pass]')) button.onclick=()=>{setCart(button.dataset.addPass);location.assign('/cart');};
  regionRate(country).then(rate=>{
    for(const plan of boot.plans){
      const local=root.querySelector('[data-local-plan="'+CSS.escape(plan.id)+'"]'), amount=estimate(plan.amount,rate);
      if(local) {
        local.hidden=!amount;local.textContent=amount?t('approxPrice')+' '+amount:'';
      }
    }
  });
}
function cartPage(root,boot,country) {
  const plan=boot.plans.find(item=>item.id===cartPass());
  root.innerHTML=intro('cart',t('cartDescription'))+(plan?'<div class="checkout-layout"><section class="panel stack"><p class="eyebrow">'
    +safe(duration(plan.months))+'</p><h2>'+safe(planName(plan))+'</h2><p class="muted">'+safe(streams(plan.connections))
    +'</p><div class="portal-links">'+anchor('/plans','browsePlans',true)+'<button class="button button-outline" id="remove-pass" type="button">'+clean('removePass')+'</button></div></section>'
    +'<aside class="panel stack checkout-summary"><h2>'+clean('orderSummary')+'</h2><dl class="checkout-breakdown"><div class="checkout-total"><dt>'
    +clean('subtotal')+'</dt><dd>'+safe(toMoney(plan.amount))+'</dd></div></dl><p class="local-amount" id="cart-estimate" hidden></p>'
    +(boot.invoiceAssistance?'<p class="muted">'+clean('couponAtCheckout')+'</p>'+anchor('/checkout?plan='+encodeURIComponent(plan.id),'prepareInvoice')
      :notes(t('invoicesPaused'))+anchor('/?chat=1','chat',true))+'</aside></div>'
    :'<div class="panel stack">'+notes(t('cartEmpty'))+'<div class="portal-links">'+anchor('/plans','browsePlans')+'</div></div>');
  if(!plan){if(cartPass()) setCart('');return;}
  root.querySelector('#remove-pass').onclick=()=>{setCart('');cartPage(root,boot,country);};
  regionRate(country).then(rate=>{
    const local=root.querySelector('#cart-estimate'), amount=estimate(plan.amount,rate);
    if(local){local.hidden=!amount;local.textContent=amount?t('approxPrice')+' '+amount+' · '+t('payableEUR'):'';}
  });
}
function faqPage(root,boot) {
  const pairs=['faq1','faq2','faq3','faq4','faq5'].map(key=>[t(key+'q'),t(key+'a')]);
  pairs.push([t('freeTrial'),t(boot.trialEnabled?'trialTeaser':'trialPaused')],
    [t('refundPolicy'),'Contact support with the order ID and a short description. Do not share your card number or password.'],
    [t('couponCode'),t(boot.invoiceAssistance?'couponAtCheckout':'invoicesPaused')]);
  root.innerHTML=intro('faqPage',t('faqCopy'))+'<div class="help-layout admin-layout"><aside class="panel stack">'+anchor('/contact','contactPage',true)
    +anchor('/help','helpGuides',true)+anchor('/refunds','refundPolicy',true)+'</aside><section class="panel stack">'
    +'<label class="stack" for="faq-search">'+clean('searchFaq')+'<input id="faq-search" type="search" maxlength="120"></label>'
    +'<div class="questions" id="faq-list">'+pairs.map(([q,a])=>'<details><summary>'+safe(q)+'</summary><p>'+safe(a)+'</p></details>').join('')
    +'</div><p id="faq-empty" class="notice" role="status" hidden>'+clean('noFaqResults')+'</p></section></div>';
  root.querySelector('#faq-search').oninput=event=>{
    const query=event.target.value.trim().toLocaleLowerCase(currentLanguage());
    let visible=0;
    for(const item of root.querySelectorAll('#faq-list details')) {
      item.hidden=!item.textContent.toLocaleLowerCase(currentLanguage()).includes(query);
      if(!item.hidden) visible++;
    }
    root.querySelector('#faq-empty').hidden=visible>0;
  };
}
export function renderSitePage(root,path,boot,country) {
  if(path==='/plans') return plansPage(root,boot,country);
  if(path==='/cart') return cartPage(root,boot,country);
  if(path==='/faq') return faqPage(root,boot);
  if(path==='/billing' || path==='/streaming-checklist') {
    const billing=path==='/billing';
    const entries=billing?[
      ['selectPass','pricingCopy','/plans','browsePlans'],
      boot.invoiceAssistance?['invoiceOptions',boot.whatsapp?'invoiceOptionsBoth':'invoiceOptionsChat','/checkout','prepareInvoice']
        :['invoiceOptions','invoicesPaused','/?chat=1','contactPage'],
      ['step3Title','invoiceAfter','/account','myAccount'],
    ]:[
      ['devicesPage','checklistDevice','/devices','helpGuides'],['regionLineup','availability','/regions','regionLineup'],
      ...(boot.trialEnabled?[['freeTrial','trialTeaser','/trial','requestTrial']]:[]),
    ];
    root.innerHTML=intro(billing?'billingGuide':'checklistPage',t(billing?'invoiceIntro':'checklistIntro'))
      +'<div class="details-grid">'+entries.map(([heading,copy,href,action],i)=>tile(t(heading),t(copy),href,action,'0'+(i+1))).join('')+'</div>'
      +'<div class="trial-strip"><div><h3>'+clean('contactPage')+'</h3><p>'+clean('authNeedHelp')+'</p></div>'+anchor('/?chat=1','invoiceChat',true)+'</div>';
  } else if(path==='/devices') {
    const deviceNote=currentLanguage()==='en' && boot.storefront?.deviceNote;
    root.innerHTML=intro('devicesPage',t('setupCopy'))+(deviceNote?notes(deviceNote):'')
      +'<div class="details-grid">'+setupLinks.map(([name,href,key,index])=>tile(name,t(key),href,'helpGuides',index,
        currentLanguage()==='en'?deviceGuideNote(boot.storefront,href.split('#')[1]):'')).join('')
      +tile(t('getSetupHelp'),t('regionVerify'),'/contact','contactPage','06')+'</div>';
  } else if(path==='/how-it-works') {
    root.innerHTML=intro('howPage',t('setupCopy'))+'<div class="details-grid">'
      +tile(t('step1Title'),t(boot.invoiceAssistance?'step1':'pricingCopy'),'/plans','browsePlans','01')+tile(t('step2Title'),t('step2'),'/account','myAccount','02')
      +tile(t('step3Title'),t('step3'),'/devices','helpGuides','03')+'</div>'+(boot.trialEnabled?trialOffer('tryFirst'):'');
  } else if(path==='/about') {
    root.innerHTML=intro('aboutPage',t('heroCopy'))+'<div class="about-grid"><img src="/media/city-hero-v1.webp" width="1440" height="1801" alt="" decoding="async">'
      +'<section class="panel stack"><h2>'+clean('howPage')+'</h2><p class="muted">'+clean('pricingCopy')+'</p><p class="muted">'+clean('availability')
      +'</p><div class="portal-links">'+anchor('/how-it-works','howPage')+anchor('/regions','regionLineup',true)+'</div></section></div>';
  } else if(path==='/contact') {
    const business=root.querySelector('[data-public-business]');
    root.innerHTML=intro('contactPage',t('faqCopy'))+'<div class="details-grid">'+tile(t('chat'),t('chatEmpty'),'/?chat=1','openChat','01')
      +tile(t('getSetupHelp'),t('regionVerify'),'/devices','helpGuides','02')
      +tile(t('refundPolicy'),'For billing or activation questions, include your order ID when you message support. Never share passwords or full card details.','/refunds','refundPolicy','03')
      +'</div><div class="trial-strip"><div><h3>'+clean('contactPage')+'</h3><p>'+clean(boot.whatsapp?'waContactHelp':'authNeedHelp')+'</p></div><div class="portal-links">'
      +whatsappButton(boot.whatsapp,t('waGreeting'))
      +(boot.supportEmail?'<a class="button button-outline" href="mailto:'+safe(boot.supportEmail)+'">'+clean('email')+'</a>':'')
      +anchor('/faq','faqPage',true)+'</div></div>';
    if(business) root.append(business);
  }
}
