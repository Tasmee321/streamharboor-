const routes=[
  ['refund',/\b(refund|money back|r[ée]clam|rembours\w*|erstatt\w*|r[üu]ckzahlung|paisa wapas)\b/u,'/refunds','Refund policy',[
    'Send your order ID and what went wrong. The team will review the payment and let you know the next step. Do not share card details.',
    'Senden Sie Ihre Bestellnummer und eine kurze Beschreibung. Teilen Sie keine Kartendaten.',
    'Envoyez votre numéro de commande et décrivez le problème. Ne partagez pas vos données de carte.']],
  ['invoice',/\b(invoice|receipt|billing|facture|re[çc]u|rechnung|quittung|whatsapp|bill chahiye)\b/u,'/contact','Contact support',[
    'For a new invoice, open checkout, choose your pass and use the team-assisted invoice option if shown. For a paid order, open My Account and share only the order ID with support.',
    'Für eine neue Rechnung nutzen Sie die Option an der Kasse, wenn sie angezeigt wird. Teilen Sie bei einer bezahlten Bestellung nur die Bestellnummer mit.',
    'Pour une nouvelle facture, utilisez l’option au paiement si elle est affichée. Pour une commande payée, communiquez uniquement son numéro.']],
  ['trial',/\b(trial|try for free|free test|essai|probeabo|testangebot|testzugang|trail)\b/u,'/trial','Request a trial',[
    'You can request one free trial per account without a card. The trial page shows the current duration. It starts when the team activates it and posts setup details.',
    'Sie können pro Konto einen 24-Stunden-Test ohne Karte anfragen. Die Laufzeit beginnt nach Freischaltung.',
    'Demandez un essai de 24 heures par compte, sans carte. Il commence après activation par notre équipe.']],
  ['coupon',/\b(coupons?|promo\w*|discount|voucher|rabatt\w*|gutschein\w*|remise|reduction)\b/u,'/plans','View plans',[
    'Enter your code in the coupon field at checkout and choose Apply. The updated EUR total appears before you continue.',
    'Geben Sie den Gutschein an der Kasse ein. Nach dem Anwenden erscheint der aktualisierte EUR-Betrag.',
    'Saisissez le code au paiement, puis choisissez Appliquer. Le total en euros est recalculé.']],
  ['payment',/\b(payment\w*|card declined|paid|paiement\w*|zahlung\w*|stripe|pay|paisa)\b/u,'/account','Check your order',[
    'Card payments are confirmed only after Stripe verifies them. If your account still shows pending, send support the order ID before trying again.',
    'Kartenzahlungen werden erst nach Stripe-Bestätigung angezeigt. Nennen Sie dem Support bei einer ausstehenden Zahlung Ihre Bestellnummer.',
    'Le paiement est confirmé après vérification par Stripe. Si le statut reste en attente, envoyez votre numéro de commande au support.']],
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
    'Compare the current prices and durations on Plans. Passes are one-time purchases. A local estimate may be shown, but the checkout charge is in EUR.',
    'Vergleichen Sie Preise und Laufzeiten unter Tarife. Pässe verlängern sich nicht automatisch; abgerechnet wird in EUR.',
    'Comparez les prix et durées sur la page des offres. Les pass ne se renouvellent pas et le paiement se fait en euros.']],
];
const fallback=[
  'Thanks for reaching out. We received your message. Someone from our team will reply here when available.',
  'Danke für Ihre Nachricht. Unser Team antwortet hier, sobald jemand verfügbar ist.',
  'Merci pour votre message. Notre équipe vous répondra ici dès que possible.',
];
export function answerSupport(message,language) {
  const key=String(message).normalize('NFKC').toLowerCase();
  const index=language==='de'?1:language==='fr'?2:0;
  if(!/\b(human|(?:speak|talk) to (?:an? )?(?:person|agent)|mit einem menschen|parler [àa] (?:une? )?personne)\b/u.test(key)) {
    for(const [topic,pattern,href,label,answers] of routes) {
      if(pattern.test(key)) return {topic,href,label: index===0?label:index===1?'Anleitung öffnen':'Voir le guide',body:answers[index]};
    }
  }
  return {topic:'received',href:null,label:null,body:fallback[index]};
}
