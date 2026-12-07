const brand = 'StreamHarbor TV';
const summary = 'StreamHarbor TV offers one-time IPTV passes for compatible smart TVs, streaming devices, phones and computers. Passes do not renew automatically. Programming and device availability vary by region and pass.';
const escapeMarkup = (value) => value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const absolute = (path,base) => new URL(path,base).href;
const euros = (plan) => (plan.amount/100).toFixed(2);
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
    const enhanced=html.replace('</head>',()=>links+'  <script type="application/ld+json">'+schema+'</script>\n</head>')
      .replace('<!-- customer reviews -->',()=>reviewCards(reviews));
    return plans.length ? enhanced.replace('<p class="notice" data-t="loading">Loading plans…</p>',()=>staticPlans(plans)) : enhanced;
  }
  const [title,description]=pages.get(route).map(escapeMarkup);
  return html
    .replace('<title>StreamHarbor TV — Account</title>',()=>'<title>'+title+' · '+brand+'</title>')
    .replace('<meta name="robots" content="noindex">',()=>'<meta name="description" content="'+description+'">')
    .replace('</head>',()=>links+'</head>')
    .replace('<p class="notice" role="status">Loading your workspace…</p>',()=>'<section class="portal-top" data-public-summary><p class="eyebrow">STREAMHARBOR TV</p><h1>'+title+'</h1><p>'+description+'</p></section>'
      +(route === '/plans' && plans.length ? '<section class="plan-grid" aria-label="Available passes">'+staticPlans(plans)+'</section>' : ''));
}
