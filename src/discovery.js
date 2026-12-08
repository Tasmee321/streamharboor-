import { deviceGuideNote, homeScenes } from '../public/storefront-content.js';
import { policies } from './policies.js';
import { publicAddressLine, supportTelephone } from './public-identity.js';
import { publicPages, publicLastmod } from './public-pages.js';

const brand = 'StreamHarbor TV';
const summary = 'StreamHarbor TV offers one-time IPTV passes for compatible smart TVs, streaming devices, phones and computers. Passes do not renew automatically. Programming and device availability vary by region and pass.';
const escapeMarkup = (value) => value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const absolute = (path,base) => new URL(path,base).href;
const euros = (plan) => (plan.amount/100).toFixed(2);
const trialPaused='New free trial requests are currently paused. Existing trials and requests are not affected.';
const invoicesPaused='New invoice requests are currently paused. Contact support if you already have an invoice.';
const regionName = new Intl.DisplayNames('en',{type:'region'});
const regionList=settings=>settings.regions?.map(code=>regionName.of(code)+' ('+code+')').join(', ') || '';
export const markdownType='text/markdown; charset=utf-8';

export function acceptsMarkdown(accept='') {
  const quality=new Map();
  for (const item of accept.toLowerCase().split(',')) {
    const [media,...parameters]=item.trim().split(';');
    const q=parameters.map(value=>value.match(/^\s*q\s*=\s*(.*)$/)?.[1].trim()).find(value=>value!==undefined);
    const value=q===undefined?1:/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?|\.\d{1,3})$/.test(q)?Number(q):0;
    quality.set(media.trim(),Math.max(value,quality.get(media.trim()) ?? 0));
  }
  const markdown=quality.get('text/markdown') ?? 0;
  const html=quality.get('text/html') ?? quality.get('text/*') ?? quality.get('*/*') ?? 0;
  return markdown>0 && markdown>=html;
}
function staticPlans(plans) {
  return plans.map(plan=>'<article class="plan"><p class="eyebrow">'+plan.months+' month'+(plan.months===1?'':'s')
    +'</p><h3>'+escapeMarkup(plan.name)+'</h3><p class="amount">€'+euros(plan)
    +'</p><p>'+plan.connections+' simultaneous stream'+(plan.connections===1?'':'s')+'</p></article>').join('');
}
function pricingContent(plans,settings) {
  const invoice=settings.invoiceEnabled===false?invoicesPaused:
    'Prepare an invoice request and continue with support. No online payment is taken on the website.';
  return '<section class="panel stack" aria-labelledby="pricing-title"><h2 id="pricing-title">Compare one-time IPTV passes</h2>'
    +'<p class="muted">Prices are in EUR. Each pass shows its duration and simultaneous stream limit. Passes do not renew automatically.</p>'
    +(plans.length?'<div class="plan-grid" aria-label="Available passes">'+staticPlans(plans)+'</div>':'')
    +'<p class="muted">'+invoice+'</p><p class="muted">'+trialCopy(settings)+'</p>'
    +'<div class="portal-links"><a class="button button-outline" href="/billing">Read the billing guide</a>'
    +'<a class="button button-outline" href="/trial">View trial details</a>'
    +'<a class="button button-outline" href="/devices">Check your device</a></div></section>';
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
  '/streaming-checklist':[
    ['Confirm the device','Check the exact model, operating system and app-store region before choosing a player.','/devices','Check compatibility'],
    ['Confirm availability','Ask support about the channels or programming you need. Availability can vary by country and pass.','/regions','Check listed countries'],
    ['Try a compatible player','Request a free trial to test playback on your device before buying a pass.','/trial','View trial details'],
  ],
  '/how-it-works':[
    ['Compare passes','Choose a duration and number of simultaneous streams. Paid passes do not renew automatically.','/plans','Compare passes'],
    ['Request an invoice','Sign in to prepare an invoice request and continue with support. The site does not take online payment.','/checkout','Prepare an invoice request'],
    ['Activate and set up','After support records payment and activates the pass, follow the device instructions in your account.','/help','Find setup steps'],
  ],
  '/about':[
    ['The storefront',summary,'/how-it-works','How it works'],
    ['Compatibility and coverage','Check your exact device and region with support before buying a pass for specific programming.','/devices','Check devices'],
  ],
  '/contact':[
    ['Live Chat','Ask about plans, activation, billing or a device. For an existing order, include its reference but never share a password or verification code.','/?chat=1','Open Live Chat'],
    ['Device support','Tell support your device model, operating system, country and the error you see.','/help','Browse setup guides'],
    ['Billing and refunds','Use the order reference and purchase date to help support locate your invoice or payment.','/refunds','Read the refund policy'],
  ],
  '/regions':[
    ['Check availability','Even in a listed country, programming and device support can vary. Ask about the exact content and device before buying.','/contact','Ask support'],
    ['United Kingdom','Check the UK plan, trial and setup options before choosing a pass.','/uk','UK IPTV guide'],
    ['Programming categories','Live sport, films and series, international TV, documentaries and culture are example categories, not guaranteed channels.','/plans','Compare passes'],
  ],
};

function guideEntries(route,settings) {
  const entries=route==='/uk'?ukGuide(settings):route==='/trial' && settings.trialEnabled===false?[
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
  return {deviceNote,entries:(entries || []).map(([heading,copy,path,label,id])=>
    [heading,copy,path,label,id,deviceGuideNote(settings.storefront,route==='/devices'?path.split('#')[1]:id)])};
}

function ukGuide(settings) {
  const listed=settings.regions?.includes('GB');
  return [
    ['Check your UK availability',listed?'United Kingdom is in the current list of countries. Ask about the exact programme, device model and app-store region before you buy.':
      'UK availability is not confirmed on the current country list. Check with support before ordering.','/regions','View listed countries'],
    ['Compare pass prices and invoices',settings.invoiceEnabled===false?invoicesPaused:
      'Prices are quoted in EUR. Compare the full pass price, length and simultaneous stream limit. A UK currency estimate is not the amount payable. Request an invoice and confirm payment with support; the website does not take online card payment or renew passes automatically.',
      '/plans','Compare IPTV passes and prices'],
    ['Test a player before buying',trialCopy(settings),'/trial','Check free trial availability'],
    ['Set up Android or Fire TV','Check the exact device and app-store region. Install the compatible player named in your setup instructions. After activation, test playback on one device before using additional connections.',
      '/help#fire','Open the Fire TV setup guide'],
    ['Set up a smart TV or Apple device','Samsung Tizen and LG webOS use different app stores, and a player can support iPhone without supporting Apple TV. Check the model and operating system with support first.',
      '/devices','Check smart TV and Apple compatibility'],
    ['Get help after activation','Use the pass reference in your account and tell support your device model and the playback error. Do not send passwords or verification codes in chat.',
      '/contact','Contact StreamHarbor TV support'],
  ];
}

function guideSections(route,settings) {
  const {deviceNote,entries}=guideEntries(route,settings);
  return (deviceNote?'<p class="notice">'+escapeMarkup(deviceNote)+'</p>':'')+(entries.length?'<div class="details-grid">'
    +entries.map(([heading,copy,path,label,id,platformNote])=>{
      return '<section class="panel detail-tile"'+(id?' id="'+id+'"':'')+'><h2>'+escapeMarkup(heading)
        +'</h2><p class="muted">'+escapeMarkup(copy)+'</p>'+(platformNote?'<p class="notice">'+escapeMarkup(platformNote)+'</p>':'')
        +'<a class="checkout-return" href="'+path+'">'+escapeMarkup(label)+'</a></section>';
    }).join('')
    +'</div>':'');
}

function policyPage(route,title,description) {
  const [label,sections]=policies[route];
  const links=Object.entries(policies).map(([path,[key]])=>'<a class="button button-small button-outline" href="'+path+'"'
    +(path===route?' aria-current="page"':'')+' data-t="'+key+'">'+escapeMarkup(publicPages.get(path)[0])+'</a>').join('');
  const actions=route==='/privacy'
    ? '<div class="portal-links"><a class="button" href="/contact" data-t="contactPage">Contact support</a>'
      +'<a class="button button-outline" href="https://myaccount.google.com/connections" lang="en">Google Account connections</a></div>'
    : '<a class="button" href="/?chat=1" data-t="chat">Live chat</a>';
  return '<div class="policy-page" data-policy-page="'+label+'"><div class="portal-top"><p class="eyebrow">STREAMHARBOR TV</p>'
    +'<h1 data-t="'+label+'">'+title+'</h1><p lang="en">'+description+'</p></div><nav class="portal-links" aria-label="Policies">'+links+'</nav>'
    +'<div class="stack policy-body">'+sections.map(([heading,...paragraphs])=>'<section class="panel" lang="en"><h2>'+escapeMarkup(heading)+'</h2>'
      +paragraphs.map(copy=>'<p class="muted">'+escapeMarkup(copy)+'</p>').join('')+'</section>').join('')+actions+'</div></div>';
}

export function discoveryResponse(route,base,revisions,identityLastmod) {
  const plain = 'text/plain; charset=utf-8';
  if (route === '/robots.txt') {
    return { type:plain, body:'User-agent: *\nDisallow: /api/\nContent-Signal: search=yes\n\nSitemap: '+absolute('/sitemap.xml',base)+'\n' };
  }
  if (route === '/sitemap.xml') {
    const urls=['/',...publicPages.keys()].map(path=>'<url><loc>'+escapeMarkup(absolute(path,base))+'</loc><lastmod>'
      +publicLastmod(path,revisions,identityLastmod)+'</lastmod></url>');
    return { type:'application/xml; charset=utf-8',
      body:'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.join('\n')+'\n</urlset>\n' };
  }
  if (route === '/llms.txt') {
    const links=[...publicPages].map(([path,[title,description]])=>'- ['+title+']('+absolute(path,base)+'): '+description);
    return { type:plain, body:'# '+brand+'\n\n> '+summary+'\n\n## Public pages\n\n'+links.join('\n')+'\n' };
  }
  return null;
}

function publicBusinessHtml(settings,identity) {
  const phone=supportTelephone(settings);
  return '<section class="panel stack public-business" data-public-business lang="en"><h2>Business information</h2>'
    +'<p>'+((identity.address.streetAddress || identity.address.addressLocality)?'Business address: ':'Business country: ')
    +escapeMarkup(publicAddressLine(identity))+'</p>'
    +(phone?'<p>WhatsApp support: <a href="https://wa.me/'+phone.slice(1)+'">'+phone+'</a></p>':'')
    +(identity.sameAs.length?'<h3>Official profiles</h3><ul>'
      +identity.sameAs.map(url=>'<li><a href="'+escapeMarkup(url)+'">'+escapeMarkup(new URL(url).hostname)+'</a></li>').join('')+'</ul>':'')
    +'</section>';
}

const schemaMarkup=value=>JSON.stringify(value).replaceAll('<','\\u003c');

function socialMetadata(title,description,base) {
  return '  <meta property="og:title" content="'+title+'">\n'
    +'  <meta property="og:description" content="'+description+'">\n'
    +'  <meta property="og:type" content="website">\n'
    +'  <meta property="og:site_name" content="'+brand+'">\n'
    +'  <meta property="og:image" content="'+escapeMarkup(absolute('/media/arena-hero-v2.webp',base))+'">\n'
    +'  <meta property="og:image:alt" content="Sports arena background on the StreamHarbor TV website">\n'
    +'  <meta name="twitter:card" content="summary_large_image">\n';
}

function publicCrumbs(route,title,base) {
  const trail=[['/','Home'],...(route==='/uk'?[['/regions','Countries and lineup']]:[]),[route,title]];
  const url=absolute(route,base);
  const breadcrumb=url+'#breadcrumb';
  const graph=[
    {'@type':'WebPage','@id':url+'#page',url,name:title,isPartOf:{'@id':absolute('/',base)+'#website'},breadcrumb:{'@id':breadcrumb}},
    {'@type':'BreadcrumbList','@id':breadcrumb,itemListElement:trail.map(([path,name],i)=>
      ({'@type':'ListItem',position:i+1,name,item:absolute(path,base)}))},
  ];
  return {
    html:'<nav class="wrap site-breadcrumbs" aria-label="Breadcrumb" lang="en"><ol>'+trail.map(([path,name])=>path===route
      ?'<li aria-current="page">'+escapeMarkup(name)+'</li>'
      :'<li><a href="'+path+'">'+escapeMarkup(name)+'</a></li>').join('')+'</ol></nav>\n  ',
    schema:schemaMarkup({'@context':'https://schema.org','@graph':graph}),
  };
}

export function renderPublicHtml(html,route,base,identity,{plans=[],settings={},reviews=[]}={}) {
  const canonical=escapeMarkup(absolute(route,base));
  const links='\n  <link rel="canonical" href="'+canonical+'">\n  <meta property="og:url" content="'+canonical+'">\n';
  if (route === '/') {
    const url=absolute('/',base);
    const organization=url+'#organization';
    const contact={ '@type':'ContactPoint',contactType:'customer support',url:absolute('/contact',base) };
    if (settings.supportEmail) contact.email=settings.supportEmail;
    const telephone=supportTelephone(settings);
    if (telephone) contact.telephone=telephone;
    const business={ '@type':'Organization','@id':organization,name:brand,url,description:summary,logo:absolute('/favicon.png',base),
      address:identity.address,contactPoint:contact };
    if (telephone) business.telephone=telephone;
    if (identity.sameAs.length) business.sameAs=identity.sameAs;
    const graph=[
      business,
      { '@type':'WebSite','@id':url+'#website',name:brand,url,description:summary,publisher:{'@id':organization} },
    ];
    if (plans.length) graph.push({ '@type':'Service',name:'StreamHarbor TV IPTV passes',provider:{'@id':organization},
      description:summary,url:absolute('/plans',base),offers:plans.map(plan=>({ '@type':'Offer',name:plan.name,
        price:euros(plan),priceCurrency:'EUR',url:absolute('/plans',base) })) });
    const schema=schemaMarkup({ '@context':'https://schema.org','@graph':graph });
    const trialHours=Number.isInteger(settings.trialHours)?settings.trialHours:72;
    const homeTitle='StreamHarbor TV — IPTV Passes, Free Trial & Device Setup';
    const homeDescription='Compare one-time IPTV passes for compatible smart TVs, Fire TV, phones and computers. Check country coverage, free trial availability and setup guides.';
    let enhanced=homeFeature(html,settings)
      .replace(/^\s*<meta property="og:(?:title|description|type)"[^>]+>\r?$/gm,'')
      .replace(/<meta name="description"[^>]+>/,()=>'<meta name="description" content="'+escapeMarkup(homeDescription)+'">')
      .replace('</head>',()=>links+socialMetadata(escapeMarkup(homeTitle),escapeMarkup(homeDescription),base)
        +'  <script type="application/ld+json">'+schema+'</script>\n</head>')
      .replace('data-trial-hours="72"','data-trial-hours="'+trialHours+'"')
      .replace('data-t="planTrial">72-hour','data-t="planTrial">'+trialHours+'-hour')
      .replace('data-t="trialTeaser">Request a 72-hour','data-t="trialTeaser">Request a '+trialHours+'-hour')
      .replace('<!-- customer reviews -->',()=>reviewCards(reviews));
    if(settings.trialEnabled===false) enhanced=enhanced.replace(/ data-trial-offer(?=[ >])/g,' data-trial-offer hidden')
      .replace('data-trial-fallback hidden','data-trial-fallback');
    return plans.length ? enhanced.replace('<p class="notice" data-t="loading">Loading plans…</p>',()=>staticPlans(plans)) : enhanced;
  }
  const [rawTitle,defaultDescription]=publicPages.get(route);
  const title=escapeMarkup(rawTitle);
  const description=escapeMarkup(route==='/trial' && settings.trialEnabled===false?trialPaused:defaultDescription);
  const crumbs=publicCrumbs(route,rawTitle,base);
  return html
    .replace('<title>StreamHarbor TV — Account</title>',()=>'<title>'+title+' · '+brand+'</title>')
    .replace('<meta name="robots" content="noindex">',()=>'<meta name="description" content="'+description+'">')
    .replace('</head>',()=>links+socialMetadata(title+' · '+brand,description,base)
      +'  <script type="application/ld+json">'+crumbs.schema+'</script>\n</head>')
    .replace('<main id="portal"',()=>crumbs.html+'<main id="portal"')
    .replace('<p class="notice" role="status">Loading your workspace…</p>',()=>Object.hasOwn(policies,route)
      ? policyPage(route,title,description)
      : '<section class="portal-top" data-public-summary'+(route==='/uk'?' data-static-guide lang="en"':'')+'><p class="eyebrow">STREAMHARBOR TV</p><h1>'+title+'</h1><p>'+description+'</p></section>'
        +(route==='/plans'?pricingContent(plans,settings):'')
        +(route==='/regions' && regionList(settings)?'<p class="notice">Listed countries: '+escapeMarkup(regionList(settings))+'</p>':'')
        +guideSections(route,settings)+(route==='/contact'?publicBusinessHtml(settings,identity):''));
}

const md = value => value.replace(/\s+/g,' ').trim().replace(/[\\`*_[\]<>|]/g,'\\$&');
const mdLink = (url,label) => '['+md(label)+'](<'+url+'>)';
const trialCopy=settings=>settings.trialEnabled===false?trialPaused
  :'The free trial lasts '+(settings.trialHours || 72)+' hours from approval. One request per account; no credit card required.';

function markdownContacts(lines,base,settings,identity) {
  const phone=supportTelephone(settings);
  lines.push('## Contact and business details','','- Business address: '+md(publicAddressLine(identity)),
    '- '+mdLink(absolute('/?chat=1',base),'Live Chat'));
  if (phone) lines.push('- '+mdLink('https://wa.me/'+phone.slice(1),'WhatsApp support: '+phone));
  if (settings.supportEmail) lines.push('- '+mdLink('mailto:'+settings.supportEmail,settings.supportEmail));
  for (const url of identity.sameAs) lines.push('- Official profile: '+mdLink(url,new URL(url).hostname));
  lines.push('');
}

export function renderPublicMarkdown(route,base,identity,{plans=[],settings={}}={}) {
  const home=route==='/';
  const [title,description]=home?[brand,summary]:publicPages.get(route);
  const lines=['# '+md(title),'',md(route==='/trial' && settings.trialEnabled===false?trialPaused:description),'',
    'Canonical URL: '+absolute(route,base),''];
  const link=(path,label)=>mdLink(absolute(path,base),label);
  if (home && settings.storefront) {
    const {heroLine1,heroLine2,heroIntro,experienceTitle,experienceIntro}=settings.storefront;
    const banner=[heroLine1,heroLine2,heroIntro].filter(Boolean);
    if (banner.length) lines.push('## Storefront update','',...banner.map(value=>'- '+md(value)),'');
    if (experienceTitle || experienceIntro) lines.push('## '+md(experienceTitle || 'The StreamHarbor experience'),'',md(experienceIntro || ''),'');
  }
  if (home || route==='/plans') {
    lines.push('## Passes and pricing','',...plans.map(plan=>'- '+md(plan.name)+': '+plan.months+' month'+(plan.months===1?'':'s')
      +', EUR '+euros(plan)+', '+plan.connections+' simultaneous stream'+(plan.connections===1?'':'s')+'.'));
    if (!plans.length) lines.push('No passes are currently listed.');
    lines.push('','Prices are in EUR. Passes are one-time purchases and do not renew automatically.',
      settings.invoiceEnabled===false?invoicesPaused:'Prepare an invoice request and continue with support. No online payment is taken on the site.',
      '',link('/billing','How billing works'),'','## Free trial','',trialCopy(settings),'',link('/trial','View trial details'),'');
  }
  if (route==='/regions' && settings.regions?.length) {
    lines.push('## Listed countries','',regionList(settings),'');
  }
  const {deviceNote,entries}=guideEntries(route,settings);
  if (deviceNote) lines.push('Device note: '+md(deviceNote),'');
  for (const [heading,copy,path,label,,platformNote] of entries) {
    lines.push('## '+md(heading),'',md(copy),'');
    if (platformNote) lines.push('Device note: '+md(platformNote),'');
    lines.push(link(path,label),'');
  }
  if (Object.hasOwn(policies,route)) {
    for (const [heading,...paragraphs] of policies[route][1]) {
      lines.push('## '+md(heading),'',...paragraphs.flatMap(copy=>[md(copy),'']));
    }
    lines.push(link('/contact','Contact support'),'');
  }
  if (home || route==='/contact') markdownContacts(lines,base,settings,identity);
  if (home) {
    lines.push('## Public pages','',...[...publicPages].map(([path,[title,desc]])=>'- '+link(path,title)+': '+md(desc)),'');
  }
  return lines.join('\n');
}
