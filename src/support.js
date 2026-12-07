const routes=[
  ['refund',/\b(refund|money back|r[ée]clam|rembours\w*|erstatt\w*|r[üu]ckzahlung|paisa wapas)\b/u,'/refunds','Refund policy',[
    'Send your order ID and what went wrong. The team will review the payment and let you know the next step. Do not share card details.',
    'Senden Sie Ihre Bestellnummer und eine kurze Beschreibung. Teilen Sie keine Kartendaten.',
    'Envoyez votre numéro de commande et décrivez le problème. Ne partagez pas vos données de carte.']],
  ['invoice',/\b(invoice|receipt|billing|facture|re[çc]u|rechnung|quittung|whatsapp|bill chahiye)\b/u,'/contact','Contact support',[
    'Choose your pass and select Prepare invoice. You’ll get a reference to use in Live Chat or WhatsApp; no payment is taken on the site.',
    'Wählen Sie einen Pass und bereiten Sie eine Rechnung vor. Nutzen Sie Ihre Referenz im Live-Chat oder per WhatsApp. Es erfolgt keine Online-Zahlung.',
    'Choisissez un pass et préparez une facture. Utilisez la référence dans le chat ou sur WhatsApp. Aucun paiement n’est pris en ligne.']],
  ['trial',/\b(trial|try for free|free test|essai|probeabo|testangebot|testzugang|trail)\b/u,'/trial','Request a trial',[
    'You can request one free trial per account without a card. The trial page shows the current duration. It starts when the team activates it and posts setup details.',
    'Sie können pro Konto einen kostenlosen Test ohne Karte anfragen. Die aktuelle Dauer steht auf der Testseite. Er beginnt nach Freischaltung.',
    'Demandez un essai gratuit par compte, sans carte. La page d’essai indique sa durée. Il commence après activation.']],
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
  ['fire',/\b(fire\s?(tv|stick)|fire os|amazon appstore)\b/u,'/help#fire','Fire TV setup',[
    'On Fire TV, look for the player named in your order in the Amazon Appstore, then follow the setup details in your account.',
    'Suchen Sie den empfohlenen Player im Amazon Appstore und folgen Sie der Anleitung im Konto.',
    'Cherchez le lecteur recommandé dans l’Amazon Appstore, puis suivez les instructions dans votre compte.']],
  ['android',/\b(android|google tv|google play)\b/u,'/help#android','Android setup',[
    'On Android or Google TV, install the compatible player from Google Play and use the source type and setup details shown on your active order.',
    'Installieren Sie den kompatiblen Player aus Google Play und nutzen Sie die Einrichtungsdetails Ihrer Bestellung.',
    'Installez le lecteur compatible depuis Google Play, puis utilisez les paramètres indiqués dans votre commande.']],
  ['apple',/\b(ios|iphone|ipad|apple tv|tvos)\b/u,'/help#ios','Apple device setup',[
    'Install a compatible player from the App Store and enter the setup details on your active order. Check whether the player supports your device and OS version.',
    'Installieren Sie einen kompatiblen Player aus dem App Store und nutzen Sie die Angaben Ihrer Bestellung.',
    'Installez un lecteur compatible depuis l’App Store, puis utilisez les paramètres de votre commande.']],
  ['smart',/\b(smart tv|samsung|tizen|lg|webos|roku|television|fernseher|t[ée]l[ée]viseur|on tv)\b/u,'/help#smart','Smart TV guide',[
    'Check your TV brand, model and year in its settings. App availability varies by model and region; share those details with support to confirm before buying.',
    'Prüfen Sie Marke, Modell und Baujahr, damit der Support die Kompatibilität bestätigen kann.',
    'Vérifiez la marque, le modèle et l’année du téléviseur afin que le support confirme la compatibilité.']],
  ['desktop',/\b(windows|macos|laptop|desktop|computer|ordinateur)\b/u,'/help#desktop','Desktop setup',[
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
  ['streams',/\b(devices?|screens?|simultaneous|connections?|ger[äa]t\w*|appareils?|[ée]crans?)\b/u,'/devices','Compatible devices',[
    'Each pass shows how many screens can stream at once. Check your device and install only the player specified in your setup instructions.',
    'Jeder Pass zeigt die Zahl gleichzeitiger Streams. Verwenden Sie den Player aus Ihrer Einrichtungsanleitung.',
    'Chaque pass indique le nombre d’écrans simultanés. Utilisez le lecteur indiqué dans vos instructions.']],
  ['plans',/\b(pric\w*|cost\w*|plans?|pass|subscription\w*|renew\w*|preis\w*|tarif\w*|prix|abonn\w*|kitna)\b/u,'/plans','Compare passes',[
    'Compare current prices and durations on Plans. Passes are one-time purchases, and your final invoice quote is in EUR.',
    'Vergleichen Sie Preise und Laufzeiten unter Tarife. Pässe verlängern sich nicht automatisch; abgerechnet wird in EUR.',
    'Comparez les prix et durées sur la page des offres. Les pass ne se renouvellent pas et le paiement se fait en euros.']],
];
const fallback=[
  'Thanks for reaching out. Could you tell me a little more about what you need help with?',
  'Danke für Ihre Nachricht. Wobei genau brauchen Sie Hilfe?',
  'Merci pour votre message. Pouvez-vous préciser votre question ?',
];
const greetings=[
  'Hi! How are you? What can I help you with today?',
  'Hallo! Wie geht es Ihnen? Wie kann ich Ihnen heute helfen?',
  'Bonjour ! Comment allez-vous ? Comment puis-je vous aider aujourd’hui ?',
];
const handoff=[
  ['I’d like to talk to an agent.','Thanks for reaching out. We’ve received your request. Our support team will reply here.'],
  ['Ich möchte mit dem Support sprechen.','Danke für Ihre Nachricht. Unser Support-Team antwortet Ihnen hier.'],
  ['Je voudrais parler à un conseiller.','Merci de nous avoir contactés. Notre équipe d’assistance vous répondra ici.'],
];
const locale=(language)=>language==='de'?1:language==='fr'?2:0;
const simple=(topic,body)=>({topic,href:null,label:null,body});
export const agentRequestText=language=>handoff[locale(language)][0];
export const agentSupport=language=>simple('handoff',handoff[locale(language)][1]);
export function cleanSupportCopy(body) {
  if (body.startsWith('Thanks for reaching out. We received your message.')) return fallback[0];
  if (body.startsWith('Danke für Ihre Nachricht. Unser Team antwortet hier')) return fallback[1];
  if (body.startsWith('Merci pour votre message. Notre équipe vous répondra ici')) return fallback[2];
  return body;
}
export function answerSupport(message,language) {
  const key=String(message).normalize('NFKC').toLowerCase().trim();
  const index=locale(language);
  if (/\b(?:human|live agent|(?:speak|talk) (?:to|with) (?:an? )?(?:person|agent|human|the team)|agent se baat|mit einem menschen|parler [àa] (?:une? )?(?:personne|conseiller))\b/u.test(key)) {
    return agentSupport(language);
  }
  for(const [topic,pattern,href,label,answers] of routes) {
    if(pattern.test(key)) return {topic,href,label:index===0?label:index===1?'Anleitung öffnen':'Voir le guide',body:answers[index]};
  }
  if (/^(?:(?:hi|hii+|hello|hey|salaam|salam|assal[aā]m(?:u|o)?[\s-]*(?:alaikum|al[aā]ykum)|good (?:morning|afternoon|evening)|how are you|how r u|k[ae]isay ho|hallo|guten tag|bonjour|bonsoir|salut|ça va)[\s!,.?]*)+$/u.test(key)) {
    return simple('greeting',greetings[index]);
  }
  return simple('received',fallback[index]);
}
