# Deploy StreamHarbor TV on Render Free

[Open the Render Blueprint](https://render.com/deploy?repo=https://github.com/Tasmee321/streamharboor-). It uses `main`, Node.js 24, and one Free web service in Frankfurt. No disk, paid instance, or Render database is provisioned.

The app needs an external database because [Render Free has an ephemeral filesystem](https://render.com/docs/free). The Blueprint uses [Turso Cloud Free](https://turso.tech/pricing), a SQLite-compatible database, so accounts, prices, orders, email and chat survive Render restarts. A new database is initialized at first boot. Do not upload or import local test data.

## First deploy

1. Create a database named `streamharbor-tv` in the [Turso dashboard](https://app.turso.tech/). Copy the database URL and create a read/write token scoped to that database. With the Turso CLI, these are `turso db show streamharbor-tv --url` and `turso db tokens create streamharbor-tv`.
2. Sign in to Render and connect `Tasmee321/streamharboor-` → branch `main` → `render.yaml`. Enter `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `OWNER_EMAIL` and a unique `OWNER_PASSWORD` (12–128 characters) in the Blueprint form. Confirm that the instance is Free before applying.
3. Wait until the service is **Live**. Open its assigned `https://…onrender.com` URL, verify `/api/health` returns `{"up":true}`, and sign in at `/admin`. The app uses that assigned domain automatically via `RENDER_EXTERNAL_URL`. Do not copy your local `APP_URL` or `PORT` to Render.
4. After the owner login works, remove just `OWNER_PASSWORD` in **Environment**. The account and its password hash are now in Turso. You can keep `OWNER_EMAIL`. Verify that the owner can still sign in after the restart.

## Enable live integrations

Add values in **Render → Environment**. Never add secret values to GitHub or `render.yaml`.

| Integration | Add on Render | Provider setup |
| --- | --- | --- |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Add `https://YOUR-RENDER-HOST/api/oauth/google/callback` under **Authorized redirect URIs** in Google Auth Platform. The host must match the actual Render URL. |
| Brevo email and OTP | `BREVO_API_KEY`, `MAIL_FROM` | Use a Brevo API key and a verified sender. Do not set `SMTP_URL` on Render Free. The application uses Brevo’s HTTPS API, since Render Free blocks standard SMTP ports. `SMTP_DAILY_LIMIT=300` is set by the Blueprint. |
| Card payments | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Add `https://YOUR-RENDER-HOST/api/stripe/webhook` in Stripe. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Verify with test keys before accepting real payments. |

Google sign-in, OTP and card checkout remain unavailable until their respective credentials are configured. See [Google and Brevo setup](INTEGRATIONS.md) for more detail. For a custom domain, attach it in Render, set `APP_URL` to its exact HTTPS origin, and update both provider callback URLs. Customer sign-in and checkout must use that canonical origin.

## Updates and backups

Deploy the latest `main` commit from **Manual Deploy** after review. Render runs `npm ci`, syntax checks and tests, then `npm start`. Keep the same Turso database and credentials across deploys. Render Free may sleep when idle, so the first request can be slow and queued mail cannot run while the process is asleep. Monitor both providers' free-tier quotas and keep separate database backups.
