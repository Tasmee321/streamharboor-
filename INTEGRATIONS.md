# Google Sign-In and Hostinger Email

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
2. Copy the TXT value Google supplies. In Hostinger DNS add a new **TXT** record with name `@` and the exact value. Leave existing mail records alone. Return to Search Console and verify ownership.
3. In **Sitemaps**, submit `https://streamharbortv.com/sitemap.xml`. Use **URL Inspection → Request indexing** on the homepage and other key public pages, such as `/plans` and `/devices`. Indexing, ranking, and favicon display are controlled by Google.

## Hostinger Email SMTP

1. In hPanel, create the mailbox `support@streamharbortv.com` under **Emails**. Use **Connect Domain** to check Hostinger’s MX, SPF and DKIM records. Keep only one SPF record at the root and one DMARC record at `_dmarc`. Leave the website and Search Console verification records unchanged.
2. In the Node.js app’s **Environment variables**, set these entries. Replace `ENCODED_MAILBOX_PASSWORD` with the URL-encoded mailbox password; store it only in hPanel or an ignored local `.env`. Use the mailbox password, not the Hostinger account password.

   ```dotenv
   SMTP_URL=smtps://support%40streamharbortv.com:ENCODED_MAILBOX_PASSWORD@smtp.hostinger.com:465
   MAIL_FROM=StreamHarbor TV <support@streamharbortv.com>
   SMTP_DAILY_LIMIT=90
   ```

   Port 465 uses implicit TLS (`smtps://`). If Hostinger directs you to port 587, use `smtp://` with port 587; the app requires STARTTLS for that scheme. During a migration, remove the old provider credential in the same save that sets the SMTP values.
3. Restart or redeploy from hPanel. In [Admin → Integrations](https://streamharbortv.com/tv/admin), click **Check connections**. This checks SMTP authentication from the deployed app without sending mail. The local equivalent is `npm.cmd run verify:mail`.
4. Request a fresh signup OTP to an inbox you control and confirm delivery. Then test password recovery on a test account. Old failed or expired OTPs are not retried. Decommission the old provider only after the new delivery works.
5. Keep the application budget at 90 attempts per rolling 24 hours for the free 100-message-per-mailbox plan to leave room for other use. **Admin → Email** displays queue status and usage. If the budget is exhausted, queued messages wait for it to free up.
