const routes=[
  ['refund',/\b(refund|money back|r[ée]clam|rembours\w*|erstatt\w*|r[üu]ckzahlung|paisa wapas)\b/u,'/refunds','Refund policy',[
    'Send your order ID and what went wrong. The team will review the payment and let you know the next step. Do not share card details.',
    'Senden Sie Ihre Bestellnummer und eine kurze Beschreibung. Teilen Sie keine Kartendaten.',
    'Envoyez votre numéro de commande et décrivez le problème. Ne partagez pas vos données de carte.']],
  ['invoice',/\b(invoice|receipt|billing|facture|re[çc]u|rechnung|quittung|whatsapp|bill chahiye)\b/u,'/contact','Contact support',[
    'Choose your pass and select Prepare invoice. You’ll get a reference to use in Live Chat{whatsapp}; no payment is taken on the site.',
    'Wählen Sie einen Pass und bereiten Sie eine Rechnung vor. Nutzen Sie Ihre Referenz im Live-Chat{whatsapp}. Es erfolgt keine Online-Zahlung.',
    'Choisissez un pass et préparez une facture. Utilisez la référence dans le chat{whatsapp}. Aucun paiement n’est pris en ligne.']],
  ['trial',/\b(trials?|trails?|try (?:it )?(?:for )?free|free (?:test|demo|preview)|essai|probeabo|testangebot|testzugang|aazma)\b/u,'/trial','Request a trial',[
    'The free trial lasts {duration} from activation and is limited to one per account. No card is required. Sign in and choose your country and device on the trial page. You can select a pass to try. Check your account for the status and setup instructions.',
    'Der kostenlose Test dauert ab Freischaltung {duration}. Pro Konto ist ein Test möglich, ohne Karte. Melden Sie sich an und wählen Sie Land und Gerät; ein Pass ist optional. Status und Einrichtung stehen in Ihrem Konto.',
    'L’essai gratuit dure {duration} à compter de l’activation, à raison d’un essai par compte et sans carte. Connectez-vous et choisissez votre pays et votre appareil. Le choix d’un pass est facultatif. Le statut et la configuration figurent dans votre compte.']],
  ['coupon',/\b(coupons?|promo\w*|discount|voucher|rabatt\w*|gutschein\w*|remise|reduction)\b/u,'/plans','View plans',[
    'Enter your code in the coupon field at checkout and choose Apply. The updated EUR total appears before you continue.',
    'Geben Sie den Gutschein an der Kasse ein. Nach dem Anwenden erscheint der aktualisierte EUR-Betrag.',
    'Saisissez le code au paiement, puis choisissez Appliquer. Le total en euros est recalculé.']],
  ['payment',/\b(payment\w*|card declined|paid|paiement\w*|zahlung\w*|stripe|pay|paisa)\b/u,'/account','Check your order',[
    'New orders use an invoice, not online card checkout. If you’ve already paid, send support your invoice reference so we can check the status.',
    'Neue Bestellungen laufen per Rechnung, nicht per Online-Kartenzahlung. Wenn Sie schon bezahlt haben, nennen Sie uns Ihre Rechnungsreferenz.',
    'Les nouvelles commandes utilisent une facture, sans paiement par carte en ligne. Si vous avez déjà payé, communiquez votre référence de facture.']],
  ['activation',/\b(activat\w*|activ[ée]\w*|freischalt\w*|setup link|access link|pending order)\b/u,'/account','Check activation',[
    'Sign in to My Account to check your order. After activation, the team posts the setup instructions there. If they’re missing, send your order ID.',
    'Prüfen Sie Ihre Bestellung im Konto. Nach der Freischaltung finden Sie dort die Anleitung.',
    'Consultez votre commande dans votre compte. Les instructions s’affichent après activation.']],
  ['playback',/\b(buffer\w*|freez\w*|lag\w*|not playing|black screen|puffer\w*|ruckel\w*|coupure\w*|bloqu\w*|choppy|no sound)\b/u,'/help#troubleshooting','Troubleshoot playback',[
    'Test one channel on one device, restart the player and router, and try Ethernet or stronger Wi-Fi. If it still buffers, tell support your device, channel and error.',
    'Testen Sie einen Sender auf einem Gerät, starten Sie Player und Router neu und prüfen Sie die Verbindung.',
    'Testez une chaîne sur un appareil, redémarrez le lecteur et le routeur, puis vérifiez la connexion.']],
  ['fire',/\b(fire[ -]?(tv|stick)|fire os|amazon app[ -]?store)\b/u,'/help#fire','Fire TV setup',[
    'On Fire TV, look for the player named in your order in the Amazon Appstore, then follow the setup details in your account.',
    'Suchen Sie den empfohlenen Player im Amazon Appstore und folgen Sie der Anleitung im Konto.',
    'Cherchez le lecteur recommandé dans l’Amazon Appstore, puis suivez les instructions dans votre compte.']],
  ['android',/\b(android|andorid|andriod|google[ -]?tv|google play|play store|android box|shield tv)\b/u,'/help#android','Android setup',[
    'On an Android phone, tablet, Android TV, or Google TV, check your model and OS version. Install the compatible player named in your active trial or order from Google Play, then use the source type and setup details in My Account.',
    'Installieren Sie den kompatiblen Player aus Google Play und nutzen Sie die Einrichtungsdetails Ihrer Bestellung.',
    'Installez le lecteur compatible depuis Google Play, puis utilisez les paramètres indiqués dans votre commande.']],
  ['apple',/\b(ios|i[ -]os|ipados|iphone|ipone|ipad|apple[ -]?tv|tvos|apple device|app store)\b/u,'/help#ios','Apple device setup',[
    'For iPhone, iPad, or Apple TV, check your iOS, iPadOS, or tvOS version. Install the compatible player named in your active trial or order from the App Store, then use the setup details in My Account. Support can confirm compatibility for your model.',
    'Installieren Sie einen kompatiblen Player aus dem App Store und nutzen Sie die Angaben Ihrer Bestellung.',
    'Installez un lecteur compatible depuis l’App Store, puis utilisez les paramètres de votre commande.']],
  ['smart',/\b(smart tv|samsung|tizen|lg|webos|roku|television|fernseher|t[ée]l[ée]viseur|on tv)\b/u,'/help#smart','Smart TV guide',[
    'Check your TV brand, model and year in its settings. App availability varies by model and region; share those details with support to confirm before buying.',
    'Prüfen Sie Marke, Modell und Baujahr, damit der Support die Kompatibilität bestätigen kann.',
    'Vérifiez la marque, le modèle et l’année du téléviseur afin que le support confirme la compatibilité.']],
  ['desktop',/\b(windows|mac(?:os|book)?|pc|laptop|desktop|computer|ordinateur)\b/u,'/help#desktop','Desktop setup',[
    'Use a compatible desktop player, then open its network-source or playlist import option. Follow the connection format in your active order.',
    'Öffnen Sie in einem kompatiblen Player den Netzwerk- oder Playlist-Import und folgen Sie den Angaben Ihrer Bestellung.',
    'Dans un lecteur compatible, ouvrez l’import réseau ou playlist et utilisez le format de votre commande.']],
  ['account',/\b(otp|login|sign in|password|mot de passe|connexion|anmeld\w*|passwort|email code|verification code)\b/u,'/account','Open sign-in',[
    'Try the same sign-in method you used to create your account. For an email code, check spam and use it within ten minutes. Never share the code or password.',
    'Nutzen Sie dieselbe Anmeldemethode wie bei der Registrierung. Prüfen Sie den Spamordner und teilen Sie keine Codes.',
    'Utilisez la même méthode de connexion qu’à l’inscription. Vérifiez les indésirables et ne partagez jamais le code.']],
  ['lineup',/\b(channels?|lineup|sports?|films?|bundesliga|premier league|catalog\w*|senders?|senderliste|cha[îi]nes?|region\w*)\b/u,'/regions','Countries and lineup',[
    'Programming varies by region and pass. Tell support your country and what you want to watch so the team can check.',
    'Das Programm hängt von Region und Pass ab. Nennen Sie dem Support Ihr Land und den gewünschten Sender.',
    'Le programme dépend du pays et du pass. Indiquez votre pays et la chaîne recherchée au support.']],
  ['streams',/\b(devices?|screens?|simultaneous|connections?|phones?|mobiles?|tablets?|chromecast|casting|airplay|ger[äa]t\w*|appareils?|[ée]crans?)\b/u,'/devices','Compatible devices',[
    'See the setup guides for Android, iPhone/iPad/Apple TV, Fire TV, Smart TVs, Windows, and macOS. Compatibility depends on the model, OS, and app-store region. Each pass lists the number of simultaneous streams.',
    'Jeder Pass zeigt die Zahl gleichzeitiger Streams. Verwenden Sie den Player aus Ihrer Einrichtungsanleitung.',
    'Chaque pass indique le nombre d’écrans simultanés. Utilisez le lecteur indiqué dans vos instructions.']],
  ['plans',/\b(pric\w*|cost\w*|plans?|pass|subscription\w*|renew\w*|preis\w*|tarif\w*|prix|abonn\w*|kitna)\b/u,'/plans','Compare passes',[
    'Compare current prices and durations on Plans. Passes are one-time purchases, and your final invoice quote is in EUR.',
    'Vergleichen Sie Preise und Laufzeiten unter Tarife. Pässe verlängern sich nicht automatisch; abgerechnet wird in EUR.',
    'Comparez les prix et durées sur la page des offres. Les pass ne se renouvellent pas et le paiement se fait en euros.']],
];
const fallback=[
  'I don’t have an automatic answer for that. Try a topic in Quick Answers, or choose No below to talk to our team.',
  'Dazu gibt es keine automatische Antwort. Wählen Sie ein Thema in den Sofortantworten oder unten Nein, um mit dem Team zu sprechen.',
  'Je n’ai pas de réponse automatique à cette question. Choisissez un sujet dans les réponses rapides ou sélectionnez Non pour parler à l’équipe.',
];
const greetings=[
  'Hi! In Quick Answers, you can check supported countries, find device setup guides, or get details on the free trial and billing.',
  'Hallo! In den Sofortantworten finden Sie unterstützte Länder, Geräteanleitungen sowie Infos zum Test und zur Rechnung.',
  'Bonjour ! Les réponses rapides couvrent les pays, la configuration des appareils, l’essai gratuit et la facturation.',
];
const handoff=[
  ['I’d like to talk to an agent.','Thank you for reaching out. We’ve received your request. Our support team will respond here as soon as possible.'],
  ['Ich möchte mit dem Support sprechen.','Vielen Dank für Ihre Nachricht. Unser Support-Team wird Ihnen hier so bald wie möglich antworten.'],
  ['Je voudrais parler à un conseiller.','Merci de nous avoir contactés. Notre équipe d’assistance vous répondra ici dès que possible.'],
];
const oldCopy={
  greeting:['Hi! How are you? What can I help you with today?','Hallo! Wie geht es Ihnen? Wie kann ich Ihnen heute helfen?',
    'Bonjour ! Comment allez-vous ? Comment puis-je vous aider aujourd’hui ?'],
  received:['Thanks for reaching out. Could you tell me a little more about what you need help with?',
    'Danke für Ihre Nachricht. Wobei genau brauchen Sie Hilfe?','Merci pour votre message. Pouvez-vous préciser votre question ?'],
  handoff:['Thanks for reaching out. We’ve received your request. Our support team will reply here.',
    'Danke für Ihre Nachricht. Unser Support-Team antwortet Ihnen hier.','Merci de nous avoir contactés. Notre équipe d’assistance vous répondra ici.'],
};
const quickQuestions=new Map([
  ['countries',['What countries are supported?','Welche Länder werden unterstützt?','Quels pays sont pris en charge ?']],
  ['trial',['How does the free trial work?','Wie funktioniert der kostenlose Test?','Comment fonctionne l’essai gratuit ?']],
  ['plans',['What plans are available?','Welche Tarife gibt es?','Quelles offres sont disponibles ?']],
  ['invoice',['How do invoices and payments work?','Wie funktionieren Rechnungen und Zahlungen?','Comment fonctionnent les factures et les paiements ?']],
  ['activation',['How do I check activation?','Wie prüfe ich die Freischaltung?','Comment vérifier l’activation ?']],
  ['account',['How do I get a sign-in code?','Wie bekomme ich einen Anmeldecode?','Comment obtenir un code de connexion ?']],
  ['android',['How do I set up Android or Google TV?','Wie richte ich Android oder Google TV ein?','Comment configurer Android ou Google TV ?']],
  ['apple',['How do I set up my iPhone, iPad, or Apple TV?','Wie richte ich iPhone, iPad oder Apple TV ein?','Comment configurer un iPhone, iPad ou Apple TV ?']],
  ['fire',['How do I set up Fire TV?','Wie richte ich Fire TV ein?','Comment configurer Fire TV ?']],
  ['smart',['How do I set up my Smart TV?','Wie richte ich meinen Smart-TV ein?','Comment configurer mon téléviseur connecté ?']],
  ['desktop',['How do I set up Windows or Mac?','Wie richte ich Windows oder Mac ein?','Comment configurer Windows ou Mac ?']],
  ['playback',['What can I do if playback stops or buffers?','Was hilft bei Wiedergabeproblemen?','Que faire si la lecture s’arrête ou se bloque ?']],
]);
const byTopic=new Map(routes.map(route=>[route[0],route]));
const languages=['en','de','fr'];
const displayNames=languages.map(language=>new Intl.DisplayNames(language,{type:'region'}));
const listFormats=languages.map(language=>new Intl.ListFormat(language));
const hourFormats=languages.map(language=>new Intl.NumberFormat(language,{style:'unit',unit:'hour',unitDisplay:'long'}));
const locale=(language)=>language==='de'?1:language==='fr'?2:0;
const simple=(topic,body)=>({topic,href:null,label:null,body});
export const agentRequestText=language=>handoff[locale(language)][0];
export const agentSupport=language=>simple('handoff',handoff[locale(language)][1]);
export function cleanSupportCopy(body,topic) {
  const index=Object.hasOwn(oldCopy,topic)?oldCopy[topic].indexOf(body):-1;
  if(index!==-1) return topic==='greeting'?greetings[index]:topic==='handoff'?handoff[index][1]:fallback[index];
  if (topic==='received') {
    if (body.startsWith('Thanks for reaching out. We received your message.')) return fallback[0];
    if (body.startsWith('Danke für Ihre Nachricht. Unser Team antwortet hier')) return fallback[1];
    if (body.startsWith('Merci pour votre message. Notre équipe vous répondra ici')) return fallback[2];
  }
  return body;
}
function countriesAnswer(index,regions) {
  const list=listFormats[index].format(regions.map(region=>displayNames[index].of(region)));
  const body=[
    'Supported countries: '+list+'. Channels and device availability vary by country and pass. If your country isn’t listed, check with support before ordering.',
    'Unterstützte Länder: '+list+'. Sender und Geräte variieren je nach Land und Pass. Fragen Sie vor der Bestellung nach, wenn Ihr Land fehlt.',
    'Pays pris en charge : '+list+'. Les chaînes et appareils disponibles varient selon le pays et le pass. Contactez l’assistance avant de commander si votre pays ne figure pas dans la liste.',
  ][index];
  return {topic:'countries',href:'/regions',label:['Countries and lineup','Länder und Programm','Pays et programmation'][index],body};
}
function routeAnswer(route,index,{trialHours=72,trialEnabled=true,invoiceEnabled=true,whatsappEnabled=true}) {
  const [topic,,href,label,answers]=route;
  if(topic==='trial' && !trialEnabled) return {topic,href,label:['View trial status','Teststatus prüfen','Voir le statut de l’essai'][index],body:[
    'New free trial requests are currently paused. If you already requested a trial, sign in to check your status and setup.',
    'Neue Testanfragen sind derzeit pausiert. Melden Sie sich an, um den Status und die Einrichtung eines bereits angefragten Tests zu sehen.',
    'Les nouvelles demandes d’essai sont en pause. Connectez-vous pour consulter le statut et la configuration d’un essai déjà demandé.',
  ][index]};
  if((topic==='invoice' || topic==='coupon') && !invoiceEnabled) return {topic,href:'/contact',label:['Contact support','Support kontaktieren','Contacter l’assistance'][index],body:[
    'New invoice requests are currently paused. If you already have an invoice, share its reference in Live Chat for help.',
    'Neue Rechnungsanfragen sind derzeit pausiert. Wenn Sie schon eine Rechnung haben, nennen Sie dem Support im Live-Chat die Referenz.',
    'Les nouvelles demandes de facture sont en pause. Si vous avez déjà une facture, communiquez sa référence dans le chat.',
  ][index]};
  const body=topic==='trial'?answers[index].replace('{duration}',hourFormats[index].format(trialHours))
    :answers[index].replace('{whatsapp}',whatsappEnabled?[' or WhatsApp',' oder per WhatsApp',' ou sur WhatsApp'][index]:'');
  return {topic,href,label:index===0?label:index===1?'Anleitung öffnen':'Voir le guide',body};
}
export const supportTopicQuestion=(topic,language)=>quickQuestions.get(topic)?.[locale(language)];
export function supportTopicAnswer(topic,language,{regions=[],...settings}={}) {
  if(!quickQuestions.has(topic)) return null;
  const index=locale(language);
  return topic==='countries'?countriesAnswer(index,regions):routeAnswer(byTopic.get(topic),index,settings);
}
const countryListQuestion=/\b(?:co+untries|(?:supported|which|what) co+untry|co+untry (?:list|coverage|availability)|l[äa]nder(?:liste)?|(?:quel|quels) pays|pays (?:pris en charge|disponibles)|mulk|mumalik|coverage(?: area)?)\b/u;
const localAvailabilityQuestion=/\b(?:(?:available|supported|work(?:s|ing)?|use|watch|offer)(?:\s+(?:it|this|the service|streamharbor(?: tv)?))?\s+(?:in|from|outside)\s+|(?:me|mei|mein|main|mai|ma|se)\s+(?:available|supported|chal\s*(?:ta|ti|e|ay)(?:\s*g[ai])?)\b|(?:disponible|fonctionne)\s+en\s+|(?:verfügbar|funktioniert)\s+in\s+)/u;
export function answerSupport(message,language,{regions=[],...settings}={}) {
  const key=String(message).normalize('NFKC').toLowerCase().trim();
  const index=locale(language);
  if (/\b(?:human|live agent|(?:speak|talk) (?:to|with) (?:an? )?(?:person|agent|human|the team)|agent se baat|mit einem menschen|parler [àa] (?:une? )?(?:personne|conseiller))\b/u.test(key)) {
    return agentSupport(language);
  }
  if(regions.length && countryListQuestion.test(key)) return countriesAnswer(index,regions);
  const route=routes.find(([,pattern])=>pattern.test(key));
  if((route?.[0]==='android' || route?.[0]==='apple') && byTopic.get('android')[1].test(key) && byTopic.get('apple')[1].test(key)) {
    return {topic:'mobile',href:'/devices',label:['Android and Apple setup guides','Anleitungen für Android und Apple','Guides Android et Apple'][index],body:[
      'Android and Google TV use a compatible player from Google Play. iPhone, iPad, and Apple TV use a compatible player from the App Store. Check your model and OS version, then follow the setup instructions in My Account.',
      'Android und Google TV nutzen einen kompatiblen Player aus Google Play. iPhone, iPad und Apple TV nutzen einen Player aus dem App Store. Prüfen Sie Modell und Betriebssystem und folgen Sie der Anleitung in Ihrem Konto.',
      'Sur Android et Google TV, utilisez un lecteur compatible de Google Play. Sur iPhone, iPad et Apple TV, utilisez l’App Store. Vérifiez le modèle et la version du système, puis suivez les instructions de votre compte.',
    ][index]};
  }
  if(regions.length && (!route || route[0]==='lineup') && localAvailabilityQuestion.test(key)) return countriesAnswer(index,regions);
  if(route) return routeAnswer(route,index,settings);
  if (/^(?:(?:hi|hii+|hello|hey|salaam|salam|assal[aā]m(?:u|o)?[\s-]*(?:alaikum|al[aā]ykum)|good (?:morning|afternoon|evening)|how are you|how r u|k[ae]isay ho|hallo|guten tag|bonjour|bonsoir|salut|ça va)[\s!,.?]*)+$/u.test(key)) {
    return simple('greeting',greetings[index]);
  }
  return simple('received',fallback[index]);
}
