# StreamHarbor TV

IPTV subscription storefront, customer account, and operations dashboard.

## Local development

Requires Node.js 24+. Run:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [Storefront](http://127.0.0.1:3000/), [My account](http://127.0.0.1:3000/account), or [Admin](http://127.0.0.1:3000/tv/admin). Use the configured origin exactly: local requests from a different origin are rejected. The server watches backend files; refresh for storefront and style changes.

The storefront prepares invoice requests without taking online payments. An owner records payment only after confirming receipt outside the website.

## Deploy on Hostinger

Import the GitHub repository as a Node.js web app on Hostinger. Follow the [Hostinger deployment checklist](HOSTINGER.md) for build settings, Turso storage, and the Google, SMTP and Stripe environment variables.

### Set up an owner account

On a fresh database, copy `.env.example` to `.env`, set `OWNER_EMAIL` and a strong `OWNER_PASSWORD` (12–128 characters), and restart the server. Provisioning never promotes an existing non-owner account and never replaces an existing password. After provisioning, remove the bootstrap password from the environment. The owner can grant a registered user the support role in **Admin → Accounts**.

## Checkout and integrations

- **Plans:** Initial prices are €12.99, €25.99, €39.99 and €54.99 for 1, 3, 6 and 12 months. Edit prices, names, connections and visibility in the owner panel. Existing orders keep their original terms. Currency is EUR.
- **Coupons:** In **Admin → Coupons**, create or disable percentage discounts and set an optional last valid date (UTC). Checkout validates the code against the chosen pass and recalculates the total on the server. Paid orders retain the discount applied at purchase.
- **Invoice requests:** Customers prepare a reference and follow up in Live Chat or WhatsApp. Set the public WhatsApp number with `WHATSAPP_NUMBER` or **Admin → Settings**. An owner can record an offline payment in **Admin → Invoices**; staff then activate the linked order.
- **Customer and order references:** Each account has a permanent `SH-CUS-…` ID in **My Account** and new welcome emails. Each order has a separate `SH-ORD-…` reference in the account, order confirmation and order emails. The `INV-…` reference identifies the quote before payment; preparing the same open quote twice keeps its reference. Staff can look up all three IDs in **Admin → Orders** and **Admin → Invoices**. Existing orders get references on upgrade without changing their original IDs or confirmation links. References are not login credentials.
- **Trial and invoice availability:** Each plan links to a free trial when trials are open. In **Admin → Settings**, the owner can pause new trial or invoice requests independently, without changing existing trials, invoices or orders. The default trial is 72 hours; it starts at approval. Changing the duration does not change existing expiry dates. Customers get one trial request per account.
- **Countries and pricing:** Set the countries you actually support in **Admin → Settings → Country coverage**. This list drives the region picker, trial and invoice requests, and Live Chat coverage answers. A blank list falls back to `REGIONS`. Frankfurter supplies cached estimates for supported currencies; actual totals and payments are in EUR. Only set `VERIFIED_CHANNEL_COUNT` when the provider has confirmed the number.
- **Support and content:** Live Chat shows a two-second typing indicator for typed questions and visitor-selected Quick Answers. Coverage uses the complete `REGIONS` list and trial replies use the current **Admin → Settings** duration. Topics include Android/Google TV, iPhone/iPad/Apple TV, Fire TV, smart TVs, Windows/macOS, playback, plans, billing, activation and sign-in. Customers can mark an answer solved or choose an agent or WhatsApp. Agent requests appear in **Admin → Support**; the acknowledgement stays in the chat and nothing is sent to WhatsApp automatically. Quick Answers pause while a human request is pending or automatic replies are turned off. Once staff send a reply, the assistant stays muted for that conversation for 30 minutes of quiet (any queued auto-answer is dropped), so it never talks over a human.
- **Legacy Stripe:** Keep existing credentials and verified webhooks for historical Stripe orders. New orders are invoice-only. Revoking provider-side access after a refund still requires operator action.
- **Google:** Register an OAuth web application, configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and allow the exact `APP_URL/api/oauth/google/callback` URL on the Google client. Google sign-in returns visitors to their checkout, trial, or admin entry point. Existing password accounts are not silently linked to Google.
- **Email and sign-in codes:** Set `SMTP_URL` and `MAIL_FROM`. Signup, customer password recovery and email sign-in use six-digit codes that expire after 10 minutes. Existing password accounts must supply their password on the email-code sign-in path. Recovery revokes existing sessions. Staff continue to use password sign-in. Branded welcome, invoice, confirmation, activation, refund and expiry messages include plain-text alternatives. **Admin → Email** shows queued delivery status.
- **Provider setup:** See [Google OAuth and Hostinger Email setup](INTEGRATIONS.md) for the callback URI, mail DNS, SMTP authentication and delivery checks.
- **Notification controls:** In **Admin → Email**, an owner can enable individual account, payment, pass, and trial messages and adjust the renewal reminder lead time (default 3 days). Activation sends the trial-start notice; the worker queues a trial-end notice at expiry. Passes never renew or bill automatically. **All users**, **Orders**, and **Trials** have customer-scoped previews and an explicit **Queue email** action. Security codes remain customer-requested and are never shown as an admin mail option.
- **Operations dashboard:** Overview shows awaiting activation, active passes, active trials, and total chat messages. **All users** can be searched and filtered by access; account details show the trial, recent orders and invoices. Staff/visitor chat shows typing on both sides and one tick for sent, two for read.
- **Customer workspace:** In **Admin → All users → View details**, an owner can start a chat, edit and queue a customer email with a fixed recipient and account link, review recent mail status, send a custom-price invoice, record verified offline payment, activate access or a trial, and save owner-only notes. The deletion action requires the exact customer reference, revokes site access, and anonymizes retained billing records. Revoke external streaming access separately.
- **Private access delivery:** Put player credentials only in the private login field, not email, chat or notes. Access is encrypted before storage and revealed only to the signed-in customer while the order or trial is active. See the [Hostinger key setup](HOSTINGER.md#enable-private-streaming-login-delivery).
- **Cart and confirmations:** The browser cart holds one pass and uses server prices by plan ID. Customers can follow the confirmation link after offline payment is recorded, or open the order from their account.
- **Customer receipts:** Paid orders have a private **Payment receipt** link under **My Account → Your orders**. Customers can print or save the payment receipt as a PDF in their browser. It shows the recorded amount in EUR, payment time (UTC), pass and references. It is not a tax invoice. Unpaid or refunded orders do not offer a receipt. Customers can copy their invoice reference from checkout and their order or invoice reference from the order confirmation.
- **Customer access summary:** **My Account → Your access** shows the next expiring active pass, the trial status, setup links and end times in the browser’s time zone. An expired pass can open a new invoice review if the same plan is still offered and invoice requests are enabled. It does not renew or charge automatically. Invoice history distinguishes open requests, support follow-up, closed requests and recorded payments.
- **Public pages:** `/plans`, `/devices`, `/faq`, `/how-it-works`, `/billing`, `/streaming-checklist`, `/about`, and `/contact` have their own URLs. The language selector offers automatic browser selection plus English, German and French.
- **Home quick access:** The homepage links directly to plans, device setup, the customer account and Live Chat. A valid saved cart replaces the plans shortcut while invoice requests are open. Signed-in customers jump to their access summary. The shortcuts use the existing bootstrap response, with no additional API or image requests.
- **Site content:** The owner can change the opening artwork, banner text and Experience copy in **Admin → Site Content**. Under **Device guides**, add a shared note or separate public notes for Android/Google TV, Fire TV, smart TVs, Apple devices and desktop. Notes supplement the built-in guides and show in English. Never put activation links or passwords in a public note. Public prices and the FAQ, billing, trial and setup guides are readable without JavaScript.
- **Customer reviews:** Customers with a paid pass or an activated trial can leave a review from **My Account → Write a review**. The display name, rating and comment are only shown after owner approval in **Admin → Reviews**. Editing sends the review back to moderation. Customers can withdraw their review.
- **Activation:** Staff manually post a setup note and/or HTTPS access link against a paid order. The pass starts at activation. No streaming catalogue, playback or automatic provisioning is configured. Use your own authorized provider and verified device instructions.
- **Localization:** Storefront copy, plan pricing and core customer controls support English, German and French. Operational copy, admin tools and transactional emails are currently English.
- **Before public launch:** Set the canonical HTTPS `APP_URL`, use persistent storage and back it up, verify provider/device claims, publish your business's privacy and refund terms, and test Google and transactional email in staging. Never deploy local test data or credentials.

## Verification

`npm.cmd run check` checks JavaScript syntax. `npm.cmd test` exercises registration, order price integrity, admin permissions, guest chat, activation, refunds, and the email outbox against in-memory SQLite.

## Search and agent discovery

- Public pages retain their server-rendered content when the browser cannot load the storefront API. Private account, checkout, and admin pages stay out of the sitemap and Markdown output.
- `/sitemap.xml` records dates for public copy and structured data in `src/public-pages.js`. Update the affected route date when publishing a significant source edit. Database triggers record updates to public plans, published reviews, and storefront settings without bumping dates for requests or restarts.
- `/llms.txt` lists the public pages. Request any listed page with `Accept: text/markdown` for an English Markdown representation of the same public information:

```powershell
curl.exe -fsS -H "Accept: text/markdown" https://streamharbortv.com/plans
curl.exe -fsS https://streamharbortv.com/.well-known/mcp/server-card.json
```

- The public MCP connection URL is `https://streamharbortv.com/mcp` (stateless Streamable HTTP). It lists and reads allowlisted public documents only. The requested well-known card is a compatibility document; the current Server Card is at `/mcp/server-card` and linked by `/.well-known/ai-catalog.json`. It is separate from the Hostinger editor connector.
- Search indexing and favicon refresh are controlled by Google. Use [URL Inspection](https://search.google.com/search-console) to run a live test on the homepage and affected public URLs before requesting indexing.
- See the [SEO and AI discovery checklist](docs/SEO.md) for page topics, Google Search Console checks, and how to link real business profiles.

## Brand

- Brand: **StreamHarbor TV**. Search-friendly suggestion, not a domain or trademark availability claim.
- Logo: original [signal-S vector](public/mark.svg), designed to remain legible at favicon size.
- Palette: deep navy `#0B1422`, ice-blue `#91CCFF`, and raised navy glass `#162235`. Space Grotesk headings and Manrope body; their licenses are in `public/media/`.
- Reference products: [GER IPTV](https://geriptv.com/?lang=en) for duration selection, and [IPTV Ireland](https://iptv-ireland.ie/) for device guidance. Visual references: [21st.dev Hero Carousel](https://21st.dev/community/components/crafterui/hero-carousel/default) and [Feature Comparison Table](https://21st.dev/community/components/olewandowski1/comparison-3/default). The build uses native HTML, CSS and JS rather than third-party component code.
- Representative editorial photos from [Unsplash](https://unsplash.com/license), via its image CDN. Photo IDs for the feature scenes: `1522778119026-d647f0596c20`, `1489599849927-2ee91cede3ba`, `1519501025264-65ba15a82390`, `1593784991095-a205069470b6`, `1500530855697-b586d89ba3ee`, `1531058020387-3be344556be6`. The sport card uses `1461896836934-ffe607ba8211`.
