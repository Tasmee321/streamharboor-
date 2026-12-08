const country = 'United Kingdom';
const addressFields = {
  streetAddress:['PUBLIC_BUSINESS_STREET_ADDRESS',180],
  addressLocality:['PUBLIC_BUSINESS_LOCALITY',80],
  addressRegion:['PUBLIC_BUSINESS_REGION',80],
  postalCode:['PUBLIC_BUSINESS_POSTAL_CODE',24],
};

function publishedText(source,max) {
  const value=source?.trim();
  return value && value.length<=max && !/[\x00-\x1f\x7f]/.test(value)?value:undefined;
}

function officialProfiles(source,siteHostname) {
  const urls=new Set();
  for (const part of (source || '').slice(0,16000).split(/[\s,]+/)) {
    if (!part || urls.size>=20 || part.length>2048) continue;
    try {
      const url=new URL(part);
      const host=url.hostname.replace(/^www\./,'').replace(/\.$/,'');
      if (url.protocol==='https:' && !url.username && !url.password && !url.port
        && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host)
        && host!==siteHostname.replace(/^www\./,'')
        && host!=='wa.me' && host!=='whatsapp.com' && !host.endsWith('.whatsapp.com')) urls.add(url.href);
    } catch { /* An invalid value is never published or logged. */ }
  }
  return [...urls];
}

function publishedDate(source) {
  const value=source?.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return undefined;
  const date=new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===value && +date<=Date.now()?value:undefined;
}

export function publicIdentity(env, base) {
  const address={'@type':'PostalAddress',addressCountry:'GB'};
  for (const [property,[key,max]] of Object.entries(addressFields)) {
    const value=publishedText(env[key],max);
    if (value) address[property]=value;
  }
  return {
    address, country, sameAs:officialProfiles(env.PUBLIC_SAME_AS,base.hostname),
    lastmod:publishedDate(env.PUBLIC_IDENTITY_LASTMOD),
  };
}

export function publicAddressLine({address,country}) {
  return [address.streetAddress,address.addressLocality,address.addressRegion,address.postalCode,country].filter(Boolean).join(', ');
}

export function supportTelephone(settings) {
  const number=settings.whatsappNumber;
  return settings.whatsappEnabled && /^[1-9][0-9]{7,14}$/.test(number || '')?'+'+number:'';
}
