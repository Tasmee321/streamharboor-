const brand = 'StreamHarbor TV';
const summary = 'StreamHarbor TV offers one-time IPTV passes for compatible smart TVs, streaming devices, phones and computers. Passes do not renew automatically. Programming and device availability vary by region and pass.';
const escapeMarkup = (value) => value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const absolute = (path,base) => new URL(path,base).href;

export function discoveryResponse(route,base,pages) {
  const plain = 'text/plain; charset=utf-8';
  if (route === '/robots.txt') {
    return { type:plain, body:'User-agent: *\nDisallow: /api/\n\nSitemap: '+absolute('/sitemap.xml',base)+'\n' };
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

export function renderPublicHtml(html,route,base,pages) {
  const canonical=escapeMarkup(absolute(route,base));
  const links='\n  <link rel="canonical" href="'+canonical+'">\n  <meta property="og:url" content="'+canonical+'">\n';
  if (route === '/') {
    const url=absolute('/',base);
    const organization=url+'#organization';
    const schema=JSON.stringify({ '@context':'https://schema.org','@graph':[
      { '@type':'Organization','@id':organization,name:brand,url,description:summary,logo:absolute('/mark.svg',base) },
      { '@type':'WebSite','@id':url+'#website',name:brand,url,description:summary,publisher:{'@id':organization} },
    ] }).replaceAll('<','\\u003c');
    return html.replace('</head>',()=>links+'  <script type="application/ld+json">'+schema+'</script>\n</head>');
  }
  const [title,description]=pages.get(route).map(escapeMarkup);
  return html
    .replace('<title>StreamHarbor TV — Account</title>',()=>'<title>'+title+' · '+brand+'</title>')
    .replace('<meta name="robots" content="noindex">',()=>'<meta name="description" content="'+description+'">')
    .replace('</head>',()=>links+'</head>')
    .replace('<p class="notice" role="status">Loading your workspace…</p>',()=>'<section class="portal-top" data-public-summary><p class="eyebrow">STREAMHARBOR TV</p><h1>'+title+'</h1><p>'+description+'</p></section>');
}
