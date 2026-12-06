# Deploy StreamHarbor TV on Render

[Open the Render Blueprint](https://render.com/deploy?repo=https://github.com/Tasmee321/streamharboor-). The Blueprint uses `main`, Node.js 24, a single Starter web service in Frankfurt, and a 1 GB persistent disk at `/var/data`. Render bills for the instance and disk; review the total before applying the Blueprint.

The disk is required. Admin accounts, prices, orders, email queue and support messages live in SQLite; they would be lost on a Free service restart or redeploy. Render also blocks standard SMTP ports on Free web services. See [Render disks](https://render.com/docs/disks) and [Free limits](https://render.com/docs/free).

## First deploy

1. Sign in to Render, connect GitHub, select `Tasmee321/streamharboor-`, and choose the `main` branch with `render.yaml`.
2. Enter `OWNER_EMAIL` and a unique, strong `OWNER_PASSWORD` (12–128 characters) in the Render form. Do not copy your local database or credentials to production. Confirm the billed service and apply the Blueprint.
3. Wait until the service is **Live**. Open its assigned `https://…onrender.com` URL, verify `/api/health` returns `{"up":true}`, and sign in at `/admin`. The app uses that assigned domain automatically via `RENDER_EXTERNAL_URL`. Do not copy your local `APP_URL` or `PORT` to Render.
4. After the owner login works, remove just `OWNER_PASSWORD` in **Environment**. The account and its password hash are stored on disk. You can keep `OWNER_EMAIL`. Verify that the owner can still sign in after the restart.

## Enable live integrations

Add values in **Render → Environment**. Never add secret values to GitHub or `render.yaml`.

| Integration | Add on Render | Provider setup |
| --- | --- | --- |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Add `https://YOUR-RENDER-HOST/api/oauth/google/callback` under **Authorized redirect URIs** in Google Auth Platform. The host must match the actual Render URL. |
| Brevo email and OTP | `SMTP_URL`, `MAIL_FROM` | Use Brevo’s SMTP login and generated SMTP key, relay `smtp-relay.brevo.com:587` with STARTTLS, and an approved sender. `SMTP_DAILY_LIMIT=300` is set by the Blueprint. |
| Card payments | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Add `https://YOUR-RENDER-HOST/api/stripe/webhook` in Stripe. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Verify with test keys before accepting real payments. |

Google sign-in, OTP and card checkout remain unavailable until their respective credentials are configured. See [Google and Brevo setup](INTEGRATIONS.md) for more detail. For a custom domain, attach it in Render, set `APP_URL` to its exact HTTPS origin, and update both provider callback URLs. Customer sign-in and checkout must use that canonical origin.

## Updates and backups

Deploy the latest `main` commit from the service's **Manual Deploy** menu after review. The build runs `npm ci`, the syntax checks and automated tests, then starts with `npm start`. Keep the service at one instance and retain the disk attachment. A disk-backed deploy can briefly interrupt service. Keep a backup of the SQLite data; use a SQLite-consistent backup rather than copying only the active main database file while the app is running.
