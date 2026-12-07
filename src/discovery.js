import { deviceGuideNote, homeScenes } from '../public/storefront-content.js';
import { policies } from './policies.js';

const brand = 'StreamHarbor TV';
const summary = 'StreamHarbor TV offers one-time IPTV passes for compatible smart TVs, streaming devices, phones and computers. Passes do not renew automatically. Programming and device availability vary by region and pass.';
const escapeMarkup = (value) => value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const absolute = (path,base) => new URL(path,base).href;
const euros = (plan) => (plan.amount/100).toFixed(2);
const trialPaused='New free trial requests are currently paused. Existing trials and requests are not affected.';
const invoicesPaused='New invoice requests are currently paused. Contact support if you already have an invoice.';
function staticPlans(plans) {
  return plans.map(plan=>'<article class="plan"><p class="eyebrow">'+plan.months+' month'+(plan.months===1?'':'s')
    +'</p><h3>'+escapeMarkup(plan.name)+'</h3><p class="amount">€'+euros(plan)
    +'</p><p>'+plan.connections+' simultaneous stream'+(plan.connections===1?'':'s')+'</p></article>').join('');
}
function reviewCards(reviews) {
  if (!reviews.length) return '<p class="review-empty" data-t="reviewsEmpty">No reviews have been published yet.</p>';
  return reviews.map(({display_name:name,rating,body})=>'<figure class="customer-review"><div class="review-stars" role="img" aria-label="'
    +rating+' out of 5 stars">'+ '★'.repeat(rating)+'<span>'+ '★'.repeat(5-rating)+'</span></div><blockquote><p>'+escapeMarkup(body)
    +'</p></blockquote><figcaption><span class="review-initial" aria-hidden="true">'+escapeMarkup([...name][0] || '?')+'</span><strong>'
    +escapeMarkup(name)+'</strong></figcaption></figure>').join('');
}

function homeFeature(html, settings) {
  const content=settings.storefront || {};
  const position=Math.max(0,homeScenes.findIndex(scene=>scene.id===content.openingScene));
  const scene=homeScenes[position];
  const updateCopy=(markup,id,key,fallback,custom)=>{
    const element=new RegExp('(<[a-z][a-z0-9]*\\b[^>]*\\bid="'+id+'"[^>]*\\bdata-t=")[^"]+("[^>]*)>[^<]*');
    return markup.replace(element,(_match,start,end)=>start+key+end
      +(custom?' data-store-english="'+escapeMarkup(custom)+'"':'')+'>'+escapeMarkup(custom || fallback));
  };
  let next=html.replaceAll(homeScenes[0].desktop,scene.desktop)
    .replaceAll(homeScenes[0].mobile,scene.mobile)
    .replace('data-scene="0"','data-scene="'+position+'"')
    .replace('id="feature-number">01','id="feature-number">'+String(position+1).padStart(2,'0'))
    .replace(/data-scene-button="(\d+)" aria-pressed="(?:true|false)"/g,(_match,index)=>
      'data-scene-button="'+index+'" aria-pressed="'+(Number(index)===position)+'"');
  const overrides=[null,content.heroLine1,content.heroLine2,content.heroIntro];
  ['feature-kicker','feature-line1','feature-line2','feature-copy'].forEach((id,index)=>{
    next=updateCopy(next,id,scene.keys[index],scene.english[index],overrides[index]);
  });
  if(content.experienceTitle) next=updateCopy(next,'experience-title','railTitle','',content.experienceTitle);
  if(content.experienceIntro) next=updateCopy(next,'experience-copy','experienceCopy','',content.experienceIntro);
  return next;
}

const guides={
  '/faq':[
    ['Do passes renew automatically?','No. Passes are one-time purchases. Choose another pass when the current one expires.','/plans','Compare passes'],
    ['How do I pay?','Prepare an invoice request, then continue with support. No online payment is taken on the website.','/billing','Billing guide'],
    ['When can I set up my device?','After payment is recorded and staff activate your pass, check My Account for setup instructions.','/help','Device setup guides'],
    ['Can I watch on more than one device?','Check each pass for its simultaneous stream limit. Device and programming availability vary by region and pass.','/devices','Check devices'],
    ['Can I try before buying?','You can request one free trial per account. The trial starts when approved and no card is required.','/trial','View trial details'],
    ['Where do I find my order?','Sign in with the account used to request the invoice. Your order status and reference appear in My Account.','/account#orders','Open My Account'],
  ],
  '/devices':[
    ['Android and Google TV','Check the model and operating system, then use the compatible player named in your account.','/help#android','Android setup guide'],
    ['Amazon Fire TV','Check your Fire OS version and Amazon Appstore region.','/help#fire','Fire TV setup guide'],
    ['Samsung, LG and other smart TVs','Compatibility depends on the exact model, year and app store.','/help#smart','Smart TV setup guide'],
    ['iPhone, iPad and Apple TV','Check the specific device and iOS, iPadOS or tvOS version before installing a player.','/help#ios','Apple device setup guide'],
    ['Windows and macOS','Use a compatible desktop player and the instructions in your active order.','/help#desktop','Desktop setup guide'],
  ],
  '/billing':[
    ['Choose a pass','Compare the EUR price, duration and simultaneous stream limit. New passes do not renew automatically.','/plans','Compare passes and prices'],
    ['Prepare an invoice request','Sign in, review your quote and use your invoice reference when contacting support. No online payment is taken here.','/checkout','Prepare an invoice request'],
    ['Manage your order','After support records an offline payment, use My Account to check activation and find the order reference.','/account#orders','View order history'],
  ],
  '/help':[
    ['Android and Google TV','Update your device. Use Google Play to find the compatible player named in your active order and test playback on one device.','/account','Get setup details','android'],
    ['Amazon Fire TV','Update Fire OS, check the Amazon Appstore region and install the player named in your order if your model is supported.','/account','Get setup details','fire'],
    ['Samsung, LG and other smart TVs','Check the model, year and operating system. Samsung Tizen and LG webOS use different app stores.','/devices','Check device compatibility','smart'],
    ['iPhone, iPad and Apple TV','Check your operating system version and install a compatible player from the App Store before importing your setup.','/account','Get setup details','ios'],
    ['Windows and macOS','Use the desktop player and connection type from your account. Keep setup credentials and source links private.','/account','Get setup details','desktop'],
    ['Troubleshoot playback','Test one device at a time, check the network and tell support your device model and the error, without sharing passwords.','/contact','Contact support','troubleshooting'],
  ],
};

function guideSections(route,settings) {
  const entries=route==='/trial' && settings.trialEnabled===false?[
    ['Check an existing trial',trialPaused,'/account','Open My Account'],
    ['Need help?','Contact support if you have a question about an existing trial.','/contact','Contact support'],
  ]:route==='/trial'?[
    ['How long is the trial?',`The free trial lasts ${settings.trialHours || 72} hours from approval. One request is allowed per account and no credit card is needed.`,'/devices','Check supported devices'],
    ['How to start','Sign in, choose a compatible device and request a trial. Check My Account for the decision and setup instructions.','/account','Open My Account'],
  ]:guides[route]?.map(entry=>{
    if(entry[2]==='/trial' && settings.trialEnabled===false) return [entry[0],trialPaused,'/trial','View trial status'];
    if(entry[2]==='/checkout' && settings.invoiceEnabled===false) return ['Invoice availability',invoicesPaused,'/contact','Contact support'];
    if(route==='/faq' && entry[2]==='/billing' && settings.invoiceEnabled===false) return [entry[0],invoicesPaused,'/billing','Billing guide'];
    return entry;
  });
  const deviceNote=['/devices','/help'].includes(route) && settings.storefront?.deviceNote;
  return (deviceNote?'<p class="notice">'+escapeMarkup(deviceNote)+'</p>':'')+(entries?'<div class="details-grid">'
    +entries.map(([heading,copy,path,label,id])=>{
      const platformNote=deviceGuideNote(settings.storefront,route==='/devices'?path.split('#')[1]:id);
      return '<section class="panel detail-tile"'+(id?' id="'+id+'"':'')+'><h2>'+escapeMarkup(heading)
        +'</h2><p class="muted">'+escapeMarkup(copy)+'</p>'+(platformNote?'<p class="notice">'+escapeMarkup(platformNote)+'</p>':'')
        +'<a class="checkout-return" href="'+path+'">'+escapeMarkup(label)+'</a></section>';
    }).join('')
    +'</div>':'');
}

function policyPage(route,pages,title,description) {
  const [label,sections]=policies[route];
  const links=Object.entries(policies).map(([path,[key]])=>'<a class="button button-small button-outline" href="'+path+'"'
    +(path===route?' aria-current="page"':'')+' data-t="'+key+'">'+escapeMarkup(pages.get(path)[0])+'</a>').join('');
  const actions=route==='/privacy'
    ? '<div class="portal-links"><a class="button" href="/contact" data-t="contactPage">Contact support</a>'
      +'<a class="button button-outline" href="https://myaccount.google.com/connections" lang="en">Google Account connections</a></div>'
    : '<a class="button" href="/?chat=1" data-t="chat">Live chat</a>';
  return '<div class="policy-page" data-policy-page="'+label+'"><div class="portal-top"><p class="eyebrow">STREAMHARBOR TV</p>'
    +'<h1 data-t="'+label+'">'+title+'</h1><p lang="en">'+description+'</p></div><nav class="portal-links" aria-label="Policies">'+links+'</nav>'
    +'<div class="stack policy-body">'+sections.map(([heading,...paragraphs])=>'<section class="panel" lang="en"><h2>'+escapeMarkup(heading)+'</h2>'
      +paragraphs.map(copy=>'<p class="muted">'+escapeMarkup(copy)+'</p>').join('')+'</section>').join('')+actions+'</div></div>';
}

export function discoveryResponse(route,base,pages) {
  const plain = 'text/plain; charset=utf-8';
  if (route === '/robots.txt') {
    return { type:plain, body:'User-agent: *\nDisallow: /api/\nContent-Signal: search=yes\n\nSitemap: '+absolute('/sitemap.xml',base)+'\n' };
  }
  if (route === '/sitemap.xml') {
    const urls=['/',...pages.keys()].map(path=>'<url><loc>'+escapeMarkup(absolute(path,base))+'</loc></url>');
    return { type:'application/xml; charset=utf-8',
      body:'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.join('\n')+'\n</urlset>\n' };
  }
  if (route === '/llms.txt') {
    const links=[...pages].map(([path,[title,description]])=>'- ['+title+']('+absolute(path,base)+'): '+description);
    return { type:plain, body:'# '+brand+'\n\n> '+summary+'\n\n## Public pages\n\n'+links.join('\n')+'\n' };
  }
  return null;
}

export function renderPublicHtml(html,route,base,pages,{plans=[],settings={},reviews=[]}={}) {
  const canonical=escapeMarkup(absolute(route,base));
  const links='\n  <link rel="canonical" href="'+canonical+'">\n  <meta property="og:url" content="'+canonical+'">\n';
  if (route === '/') {
    const url=absolute('/',base);
    const organization=url+'#organization';
    const contact={ '@type':'ContactPoint',contactType:'customer support',url:absolute('/contact',base) };
    if (settings.supportEmail) contact.email=settings.supportEmail;
    if (settings.whatsappEnabled && settings.whatsappNumber) contact.telephone='+'+settings.whatsappNumber;
    const graph=[
      { '@type':'Organization','@id':organization,name:brand,url,description:summary,logo:absolute('/favicon.png',base),contactPoint:contact },
      { '@type':'WebSite','@id':url+'#website',name:brand,url,description:summary,publisher:{'@id':organization} },
    ];
    if (plans.length) graph.push({ '@type':'Service',name:'StreamHarbor TV IPTV passes',provider:{'@id':organization},
      description:summary,url:absolute('/plans',base),offers:plans.map(plan=>({ '@type':'Offer',name:plan.name,
        price:euros(plan),priceCurrency:'EUR',url:absolute('/plans',base) })) });
    const schema=JSON.stringify({ '@context':'https://schema.org','@graph':graph }).replaceAll('<','\\u003c');
    const trialHours=Number.isInteger(settings.trialHours)?settings.trialHours:72;
    let enhanced=homeFeature(html,settings).replace('</head>',()=>links+'  <script type="application/ld+json">'+schema+'</script>\n</head>')
      .replace('data-trial-hours="72"','data-trial-hours="'+trialHours+'"')
      .replace('data-t="planTrial">72-hour','data-t="planTrial">'+trialHours+'-hour')
      .replace('data-t="trialTeaser">Request a 72-hour','data-t="trialTeaser">Request a '+trialHours+'-hour')
      .replace('<!-- customer reviews -->',()=>reviewCards(reviews));
    if(settings.trialEnabled===false) enhanced=enhanced.replace(/ data-trial-offer(?=[ >])/g,' data-trial-offer hidden')
      .replace('data-trial-fallback hidden','data-trial-fallback');
    return plans.length ? enhanced.replace('<p class="notice" data-t="loading">Loading plans…</p>',()=>staticPlans(plans)) : enhanced;
  }
  const [title,defaultDescription]=pages.get(route).map(escapeMarkup);
  const description=route==='/trial' && settings.trialEnabled===false?escapeMarkup(trialPaused):defaultDescription;
  return html
    .replace('<title>StreamHarbor TV — Account</title>',()=>'<title>'+title+' · '+brand+'</title>')
    .replace('<meta name="robots" content="noindex">',()=>'<meta name="description" content="'+description+'">')
    .replace('</head>',()=>links+'</head>')
    .replace('<p class="notice" role="status">Loading your workspace…</p>',()=>Object.hasOwn(policies,route)
      ? policyPage(route,pages,title,description)
      : '<section class="portal-top" data-public-summary><p class="eyebrow">STREAMHARBOR TV</p><h1>'+title+'</h1><p>'+description+'</p></section>'
        +(route === '/plans' && plans.length ? '<section class="plan-grid" aria-label="Available passes">'+staticPlans(plans)+'</section>' : '')
        +guideSections(route,settings));
}
