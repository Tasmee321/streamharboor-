# StreamHarbor TV

IPTV subscription storefront, customer account, and operations dashboard.

## Local development

Requires Node.js 24+. Run:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [Storefront](http://127.0.0.1:3000/), [My account](http://127.0.0.1:3000/account), or [Admin](http://127.0.0.1:3000/admin). Use the configured origin exactly: local requests from a different origin are rejected. The server watches backend files; refresh for storefront and style changes.

Without Stripe credentials the storefront, account, price review, coupon entry, and support work locally, but checkout does not accept payment. Real paid orders require a verified Stripe webhook.

## Deploy on Render

The [Render Blueprint](render.yaml) runs one Render Free web service and uses an external Turso SQLite database. Follow the [Render deployment checklist](RENDER.md) for database credentials, first deploy and backups. Free Render supports email via `BREVO_API_KEY` (HTTPS), not SMTP.

### Set up an owner account

On a fresh database, copy `.env.example` to `.env`, set `OWNER_EMAIL` and a strong `OWNER_PASSWORD` (12–128 characters), and restart the server. Provisioning never promotes an existing non-owner account and never replaces an existing password. After provisioning, remove the bootstrap password from the environment. The owner can grant a registered user the support role in **Admin → Accounts**.

## Checkout and integrations

- **Plans:** Initial prices are €12.99, €25.99, €39.99 and €54.99 for 1, 3, 6 and 12 months. Edit prices, names, connections and visibility in the owner panel. Existing orders keep their original terms. Currency is EUR.
- **Coupons:** In **Admin → Coupons**, create or disable percentage discounts and set an optional last valid date (UTC). Checkout validates the code against the chosen pass and recalculates the total on the server. Paid orders retain the discount applied at purchase.
- **WhatsApp and invoice requests:** Set the initial support number with `WHATSAPP_NUMBER`, or edit it in **Admin → Settings**. Checkout prepares a request and shows a WhatsApp draft; the customer chooses whether to send it. Staff track requests in **Admin → Invoices**. A request is not an invoice or a payment.
- **Trial:** Customers request one 24-hour trial per account without a card at `/trial`. Staff review requests in **Admin → Trials**. The timer starts when staff enter provider setup instructions and activate the trial.
- **Countries and pricing:** Configure offered country choices with `REGIONS`. Browser locale supplies an initial choice where available, and customers can override it. Frankfurter supplies cached local-currency estimates; actual checkout totals and payments are in EUR. Only set `VERIFIED_CHANNEL_COUNT` when the provider has confirmed the number.
- **Support and content:** The storefront chat provides quick device/order answers, automatic receipt confirmation, and a red unread badge for staff replies. Device guides are at `/help`. Review the draft terms, privacy and refund pages against your actual business and market before publishing.
- **Stripe:** Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Register `/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. Verify integration in staging before live deployment. Checkout buys a fixed-term pass with no automatic renewal. Revoking any provider-side access after a refund requires operator action.
- **Google:** Register an OAuth web application, configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and allow the exact `APP_URL/api/oauth/google/callback` URL on the Google client. Google sign-in returns visitors to their checkout, trial, or admin entry point. Existing password accounts are not silently linked to Google.
- **Email and sign-in codes:** Set `BREVO_API_KEY` and `MAIL_FROM`, or use SMTP on a host that allows it. Customers can request six-digit email codes; these expire in 10 minutes and are single-use. Existing password accounts must also supply their password on the email-code tab. Staff accounts use their existing sign-in method. The app queues order-confirmation, activation, payment failure, refund and expiry emails. **Admin → Email** shows delivery status.
- **Provider setup:** See [Google OAuth and Brevo Free setup](INTEGRATIONS.md) for the callback URI, sender verification, SMTP authentication and the 300-per-day limit.
- **Cart and confirmations:** The browser cart holds one pass per checkout and uses server prices by plan ID. Customers can follow the confirmation link after payment or from their account. The order is not shown as confirmed until Stripe verifies payment.
- **Public pages:** `/plans`, `/devices`, `/faq`, `/how-it-works`, `/about`, and `/contact` have their own URLs. The language selector offers automatic browser selection plus English, German and French.
- **Activation:** Staff manually post a setup note and/or HTTPS access link against a paid order. The pass starts at activation. No streaming catalogue, playback or automatic provisioning is configured. Use your own authorized provider and verified device instructions.
- **Localization:** Storefront copy, plan pricing and core customer controls support English, German and French. Operational copy, admin tools and transactional emails are currently English.
- **Before public launch:** Set the canonical HTTPS `APP_URL`, use a reverse proxy and persistent storage, back up `data/`, verify provider/device claims, publish your business's privacy and refund terms, and exercise Stripe, Google and SMTP in staging. Local test data and credentials must not be deployed. Add verified email/password recovery before public onboarding.

## Verification

`npm.cmd run check` checks JavaScript syntax. `npm.cmd test` exercises registration, order price integrity, admin permissions, guest chat, activation, refunds, and the email outbox against in-memory SQLite.

## Brand

- Brand: **StreamHarbor TV**. Search-friendly suggestion, not a domain or trademark availability claim.
- Logo: original [signal-S vector](public/mark.svg), designed to remain legible at favicon size.
- Palette: cinema black `#100E13`, coral `#FF896D`, warm white `#FAF5F2`. Space Grotesk headings and Manrope body; their licenses are in `public/media/`.
- Reference products: [GER IPTV](https://geriptv.com/?lang=en) for duration selection, and [IPTV Ireland](https://iptv-ireland.ie/) for device guidance. Visual references: [21st.dev Hero Carousel](https://21st.dev/community/components/crafterui/hero-carousel/default) and [Feature Comparison Table](https://21st.dev/community/components/olewandowski1/comparison-3/default). The build uses native HTML, CSS and JS rather than third-party component code.
- Representative editorial photos from [Unsplash](https://unsplash.com/license), via its image CDN. Photo IDs for the feature scenes: `1522778119026-d647f0596c20`, `1489599849927-2ee91cede3ba`, `1519501025264-65ba15a82390`, `1593784991095-a205069470b6`, `1500530855697-b586d89ba3ee`, `1531058020387-3be344556be6`. The sport card uses `1461896836934-ffe607ba8211`.
