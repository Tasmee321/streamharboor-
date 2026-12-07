# Google Sign-In and Brevo Email

Use a local, ignored `.env` file copied from `.env.example`. Do not put secrets in GitHub, a browser, or a chat message.

## Google Sign-In

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project. Open **Google Auth Platform**, configure **Branding**, and choose **External** under **Audience** for public customer accounts.
2. While the app is in Testing, add the Google accounts you will use under **Test users**.
3. Under **Clients**, create an OAuth client with application type **Web application**. Add this exact **Authorized redirect URI** for the local server:
   `http://127.0.0.1:3000/api/oauth/google/callback`
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. Keep `APP_URL=http://127.0.0.1:3000` locally and restart the server. Test **Continue with Google** on `/account`.
5. Before launch, set `APP_URL` to your production HTTPS origin and add its matching `/api/oauth/google/callback` URI. Provide the required production app and privacy links, and publish the OAuth app when ready to allow general users. See [Google’s web-server OAuth instructions](https://developers.google.com/identity/protocols/oauth2/web-server).

### Production branding

In the same Cloud project that holds the running OAuth client, open [Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding). Set the app name to **StreamHarbor TV** and upload the [120×120 app logo](public/favicon.png). Use `https://streamharbortv.com/` as the homepage, `https://streamharbortv.com/privacy` as the privacy policy, and `https://streamharbortv.com/terms` as the terms. Set a support email you control and add `streamharbortv.com` under **Authorized domains**. Keep the exact web-client callback `https://streamharbortv.com/api/oauth/google/callback`. Publish for external customers in **Audience** when ready, and complete [Brand Verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) if prompted. Google controls when and where the logo is shown.

For re-verification, deploy the public homepage and detailed privacy policy before selecting **I have fixed the issues → Proceed** in Branding. Check both URLs signed out, and run **URL Inspection → Test live URL** for each in [Search Console](https://search.google.com/search-console/). If Google's live test cannot fetch a URL, send the affected URL, status and test time to Hostinger Support to check CDN or firewall logs. Sending a Googlebot user-agent from a local machine does not test access for a verified Google crawler.

### Google Search Console

1. [Add a property](https://search.google.com/search-console/welcome) and choose **Domain**. Enter `streamharbortv.com` without `https://` or a path.
2. Copy the TXT value Google supplies. In Hostinger DNS add a new **TXT** record with name `@` and the exact value. Leave existing Brevo and mail records alone. Return to Search Console and verify ownership.
3. In **Sitemaps**, submit `https://streamharbortv.com/sitemap.xml`. Use **URL Inspection → Request indexing** on the homepage and other key public pages, such as `/plans` and `/devices`. Indexing, ranking, and favicon display are controlled by Google.

## Brevo Free — up to 300 emails/day

**Hostinger:** Verify your sender in Brevo, create an API key under **SMTP & API → API Keys**, then add `BREVO_API_KEY` and `MAIL_FROM` to Hostinger's **Environment variables**. Leave `SMTP_URL` unset when using the HTTPS API. Follow the [Hostinger checklist](HOSTINGER.md).

**Local or SMTP-enabled hosting:** You can also use the HTTPS API with the same two variables, or configure SMTP as below.

1. Create a [Brevo Free account](https://www.brevo.com/pricing/). Verify a sender address or authenticate your sending domain in **Settings → Senders, Domains & Dedicated IPs**. Use that verified address for `MAIL_FROM`.
2. In **Settings → SMTP & API**, generate an **SMTP key**. Use the SMTP login shown there, not your Brevo dashboard password and not a Brevo API key.
3. In the local `.env`, set the following values. Percent-encode the SMTP login and key individually if they contain URL-reserved characters.

   ```dotenv
   SMTP_URL=smtp://<encoded-smtp-login>:<encoded-smtp-key>@smtp-relay.brevo.com:587
   MAIL_FROM=StreamHarbor TV <your-verified-sender@example.com>
   SMTP_DAILY_LIMIT=300
   ```

4. Run `npm.cmd run verify:mail` for a no-delivery check. With the Brevo API this makes a [sandbox request](https://developers.brevo.com/docs/using-sandbox-mode) through the transactional sending endpoint using `MAIL_FROM`. With SMTP it verifies the connection and authentication only. Restart the server, then request one email code using a mailbox you control and confirm it arrives.
5. Check **Admin → Email** for queued emails and usage. OTP and queued transactional messages share a persistent application cap of 300 SMTP attempts per rolling 24 hours. Brevo separately enforces its own account quota, which may include mail sent by other apps. If the application cap is reached, queued mail waits until budget frees up.

### If a production email returns 403

1. In [Admin → Integrations](https://streamharbortv.com/tv/admin), click **Check connections**. The Brevo card tests the transactional endpoint **from Hostinger** without sending to any mailbox. A successful sandbox check is not proof of inbox delivery.
2. For `IP_NOT_AUTHORIZED`, open **Brevo → Security → Authorized IPs → Unauthorized IP addresses** and match the latest attempt to Hostinger’s outbound IP. Allow only the address Hostinger confirms for the app. Keep IP protection on; the domain’s DNS address is not necessarily the outgoing address.
3. For `SENDER_NOT_AUTHORIZED`, verify the address under **Brevo → Senders, Domains & Dedicated IPs** and use that address in `MAIL_FROM`. For a 401, check that `BREVO_API_KEY` in hPanel contains a Brevo API key, not an SMTP key. Leave `SMTP_URL` unset with the API.
4. For a generic 403 with no matching blocked IP, check whether Brevo transactional sending is active and ask Brevo support for the refusal reason using the attempt timestamp. Do not reset DNS or grant broad permissions to troubleshoot a 403.
5. After correcting the provider settings, recheck from production and request a **new** OTP to a mailbox you control. Failed or expired OTPs are never replayed. An outbound sending domain does not need a receiving mailbox, but receiving email at an address on the domain requires working mailbox and MX records.

For production hosting, enter the same values as environment secrets on the hosting provider. Do not upload `.env`.
