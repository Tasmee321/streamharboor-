# Deploy StreamHarbor TV on Hostinger

Connect the claimed domain `streamharbortv.com` to the Node.js web app in hPanel. Use the root domain as the canonical HTTPS origin.

## Import and run

1. Choose **Import your Git repository** and connect GitHub. Select [Tasmee321/streamharboor-](https://github.com/Tasmee321/streamharboor-), branch `main`.
2. Use Node.js **24.x** and npm. If asked for the project directory, use the repository root. If asked for a framework, choose **Other** or **Custom Node.js**, if offered. This project serves HTML, CSS and JavaScript directly from Node and does not produce a separate frontend build.
3. Use `npm ci` for dependency installation, if the wizard provides that field. In the Node.js build settings, set **Entry file** to **src/hostinger.cjs**, **Build command** to **None**, and leave **Output directory** empty. LiteSpeed loads the entry via CommonJS; the entry imports the ESM application. Keep the port assigned by the host. For direct execution outside LiteSpeed, use `npm start`.
4. Add the required environment variables below, then deploy. When TLS is active, check [the health endpoint](https://streamharbortv.com/api/health) for `{"up":true}` and sign in at [Admin](https://streamharbortv.com/tv/admin).

| Required environment variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `APP_URL` | `https://streamharbortv.com` |
| `TURSO_DATABASE_URL` | Your Turso database URL |
| `TURSO_AUTH_TOKEN` | A read/write token for that database |
| `OWNER_EMAIL` | The owner account email |
| `OWNER_PASSWORD` | A strong 12–128 character password when creating the owner for the first time |

Use the same Turso database if you want to retain its orders, accounts and settings. If the owner already exists in that database, use its existing password; the bootstrap setting does not reset it. Remove `OWNER_PASSWORD` from hosting settings after confirming the initial login. Keep all credentials in the hosting panel rather than committing them to GitHub.

### Enable private streaming login delivery

Add `ACCESS_DETAILS_KEY` in **hPanel → Node.js app → Environment variables**. If it already exists, keep the existing key. Otherwise, generate a fresh 32-byte base64 key locally and paste it into hPanel:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))" | Set-Clipboard
```

Keep a recoverable copy in a password manager. Do not commit it, send it in chat or change it after encrypted access has been issued without a migration. Save the environment and restart the app, then verify **Admin → Integrations → Secure login delivery**. If the key is missing or malformed, all other site features work; the encrypted details field stays disabled.

## Optional integrations

### Owner alerts for live chat

Every visitor message, and every request for a human agent, queues one alert email to the owner. The address used, in order, is `OWNER_EMAIL`, then **Admin → Settings → Support email**, then the first owner account in the database. Alerts use the same `SMTP_URL` mailbox as customer mail, so nothing extra is required. One alert is queued per conversation per UTC day, so a visitor who sends many messages gets a single email and `SMTP_DAILY_LIMIT` stays safe; the button in the email opens `/tv/admin`. Quick-answer topic taps do not send alerts. To switch alerts off, clear `OWNER_EMAIL` and leave the support email empty, or point `OWNER_EMAIL` at a mailbox you monitor.

- **Google:** Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register `https://streamharbortv.com/api/oauth/google/callback` under **Authorized redirect URIs** in Google Auth Platform.
- **Hostinger Email:** Use `SMTP_URL` and `MAIL_FROM` for authenticated SMTP. For the free Hostinger mailbox, use `SMTP_DAILY_LIMIT=90` to leave room under the mailbox limit of 100 messages per rolling 24 hours. OTPs and queued service emails share the application budget.
- **Legacy Stripe:** New online checkout is disabled. If you have past Stripe orders, retain the existing credentials and webhook to finish in-flight payments or handle old refunds. New orders use offline invoice requests.

In **Admin → Settings**, set the public WhatsApp number and trial duration (72 hours by default). **Admin → Integrations** checks the database and SMTP authentication from the deployed server without delivering mail. Follow the [Hostinger Email checklist](INTEGRATIONS.md#hostinger-email-smtp) for domain and delivery checks.

### Public business details (optional)

The organization schema and Contact page use United Kingdom as the business country and only show the WhatsApp support number when enabled. In the Node.js app's hPanel environment variables, set `PUBLIC_BUSINESS_STREET_ADDRESS`, `PUBLIC_BUSINESS_LOCALITY`, `PUBLIC_BUSINESS_REGION`, and `PUBLIC_BUSINESS_POSTAL_CODE` only for a confirmed address you want publicly visible. Set `PUBLIC_SAME_AS` to a comma-separated list of official HTTPS social or directory profile URLs. Leave it blank if you do not have any. Do not use private invite links or links containing access tokens. Set `PUBLIC_IDENTITY_LASTMOD` to the actual change date (`YYYY-MM-DD`) when publishing these details. Restart or redeploy from hPanel after editing the environment. No DNS changes are needed.

### Keep timed email checks running

The email worker checks due notices on startup and while the Node.js app is running. If the hosting plan stops an idle app, create an hPanel **Cron Job** for the existing domain that runs every five minutes (custom command below). This read-only check wakes the existing app; it requires no token and does not by itself send a message. Daily SMTP limits and the ordinary outbox still apply.

```sh
curl -fsS --max-time 20 https://streamharbortv.com/api/health >/dev/null
```

If using a temporary or `www` address instead, use that exact HTTPS origin consistently in `APP_URL`, Google and Stripe.
