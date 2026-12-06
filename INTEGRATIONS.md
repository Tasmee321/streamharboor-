# Google Sign-In and Brevo Email

Use a local, ignored `.env` file copied from `.env.example`. Do not put secrets in GitHub, a browser, or a chat message.

## Google Sign-In

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project. Open **Google Auth Platform**, configure **Branding**, and choose **External** under **Audience** for public customer accounts.
2. While the app is in Testing, add the Google accounts you will use under **Test users**.
3. Under **Clients**, create an OAuth client with application type **Web application**. Add this exact **Authorized redirect URI** for the local server:
   `http://127.0.0.1:3000/api/oauth/google/callback`
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. Keep `APP_URL=http://127.0.0.1:3000` locally and restart the server. Test **Continue with Google** on `/account`.
5. Before launch, set `APP_URL` to your production HTTPS origin and add its matching `/api/oauth/google/callback` URI. Provide the required production app and privacy links, and publish the OAuth app when ready to allow general users. See [Google’s web-server OAuth instructions](https://developers.google.com/identity/protocols/oauth2/web-server).

## Brevo Free — up to 300 emails/day

**Render Free:** Verify your sender in Brevo, create an API key under **SMTP & API → API Keys**, then add `BREVO_API_KEY` and `MAIL_FROM` to Render **Environment**. Leave `SMTP_URL` unset. The app sends transactional mail over HTTPS, not SMTP. Follow the [Render checklist](RENDER.md).

**Local or SMTP-enabled hosting:** You can also use the HTTPS API with the same two variables, or configure SMTP as below.

1. Create a [Brevo Free account](https://www.brevo.com/pricing/). Verify a sender address or authenticate your sending domain in **Settings → Senders, Domains & Dedicated IPs**. Use that verified address for `MAIL_FROM`.
2. In **Settings → SMTP & API**, generate an **SMTP key**. Use the SMTP login shown there, not your Brevo dashboard password and not a Brevo API key.
3. In the local `.env`, set the following values. Percent-encode the SMTP login and key individually if they contain URL-reserved characters.

   ```dotenv
   SMTP_URL=smtp://<encoded-smtp-login>:<encoded-smtp-key>@smtp-relay.brevo.com:587
   MAIL_FROM=StreamHarbor TV <your-verified-sender@example.com>
   SMTP_DAILY_LIMIT=300
   ```

4. Run `npm.cmd run verify:mail` to verify the connection and authentication without sending mail. Restart the server, then request one email code using a mailbox you control and confirm it arrives.
5. Check **Admin → Email** for queued emails and usage. OTP and queued transactional messages share a persistent application cap of 300 SMTP attempts per rolling 24 hours. Brevo separately enforces its own account quota, which may include mail sent by other apps. If the application cap is reached, queued mail waits until budget frees up.

For production hosting, enter the same values as environment secrets on the hosting provider. Do not upload `.env`.
