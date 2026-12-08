// Dates reflect changes to public copy or structured data, not deploy or request time.
export const homePage = ['StreamHarbor TV', 'One-time IPTV passes, free trial and device setup.', '2026-12-08',
  ['plans','reviews','storefront','trialEnabled','trialHours','invoiceEnabled','regionCodes','supportEmail','whatsappEnabled','whatsappNumber']];

export const publicPages = new Map([
  ['/billing',['Invoice and billing guide','Compare passes and learn how invoicing, offline payment and activation work. No online payment is taken.','2026-12-08',['invoiceEnabled','whatsappEnabled','whatsappNumber']]],
  ['/streaming-checklist',['Streaming checklist','Check your device, region and setup before requesting a StreamHarbor TV pass.','2026-12-08',['trialEnabled','trialHours']]],
  ['/plans',['IPTV passes and pricing','Compare StreamHarbor TV pass durations, estimated local prices and simultaneous stream limits.','2026-12-08',['plans','trialEnabled','trialHours','invoiceEnabled']]],
  ['/devices',['Devices and compatibility','Find setup steps and compatibility checks for Smart TVs, Fire TV, phones, tablets and computers.','2026-12-08',['storefront']]],
  ['/faq',['Frequently asked questions','Search answers about StreamHarbor TV activation, passes, playback, trials and refunds.','2026-12-08',['trialEnabled','trialHours','invoiceEnabled']]],
  ['/how-it-works',['How StreamHarbor TV works','See how to select a pass, check out, activate and set up your device.','2026-12-08',['trialEnabled','trialHours','invoiceEnabled']]],
  ['/about',['About StreamHarbor TV','Learn about the StreamHarbor TV storefront, account and support.','2026-12-08']],
  ['/contact',['Contact support','Find the right way to get help with device compatibility, activation and billing.','2026-12-08',['supportEmail','whatsappEnabled','whatsappNumber']]],
  ['/regions',['Countries and lineup','Explore programming categories and choose a country to check availability.','2026-12-08',['regionCodes','trialEnabled']]],
  ['/uk',['IPTV in the UK: plans, trial and setup','Check UK availability, one-time IPTV pass pricing, the free trial and compatible players for smart TVs and streaming devices.','2026-12-08',['regionCodes','trialEnabled','trialHours','invoiceEnabled','plans']]],
  ['/trial',['Free trial','Try StreamHarbor TV on a compatible device before requesting a paid pass. No card is required.','2026-12-08',['trialEnabled','trialHours','regionCodes','plans']]],
  ['/help',['Device setup guides','Find step-by-step setup and troubleshooting for your device.','2026-12-08',['storefront']]],
  ['/terms',['Terms of service','Read the terms for StreamHarbor TV passes, trial access and billing.','2026-12-07']],
  ['/privacy',['Privacy policy','See what information StreamHarbor TV collects, how we handle Google Sign-In data, and how to request access, corrections or deletion.','2026-12-08']],
  ['/refunds',['Refund policy','Learn how to request a review of your StreamHarbor TV order.','2026-12-07']],
]);

export const isPublicPage = route => route==='/' || publicPages.has(route);

export function publicLastmod(route, revisions, identityLastmod) {
  const [,,source,topics=[]]=route==='/'?homePage:publicPages.get(route);
  const dates=[source,...topics.map(topic=>revisions.get(topic))];
  if (route==='/' || route==='/contact') dates.push(identityLastmod);
  return dates.reduce((latest,date)=>typeof date==='string' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/.test(date)
    && date>latest?date:latest,source);
}
