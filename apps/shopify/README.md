# DualPay for Shopify

A Shopify app for DualPay, checkout for humans and AI agents. Customers check out with a manual payment method ("Pay with tUSD8 (DualPay)"), then pay the order in tUSD8 on DualPay's hosted checkout page, on the QDay Aevum testnet (chain 44005). The money goes straight to the merchant's payout address. DualPay never holds it, and there are no platform fees.

Shopify reserves its payments-app API for approved payment partners, so the app does not appear as a card-style gateway. Instead it finishes payment after checkout:

```mermaid
sequenceDiagram
    participant C as Customer
    participant S as Shopify store
    participant A as DualPay Shopify app
    participant D as DualPay API
    C->>S: Checks out with "Pay with tUSD8 (DualPay)"
    S->>A: orders/create webhook (HMAC verified)
    A->>D: POST /v1/invoices, Idempotency-Key per order
    D-->>A: invoice and checkout_url
    S-->>C: Thank-you / order status page shows "Complete payment"
    C->>D: Pays on DualPay's hosted checkout
    D->>A: invoice.paid (DualPay-Signature verified, amount and metadata matched)
    A->>S: orderMarkAsPaid (Admin GraphQL)
```

- **Only a signed `invoice.paid` webhook whose amount matches the order marks it paid.** The amount must equal both the invoice the app created and what the order still owes in Shopify, and the invoice's metadata must name this shop and order. A customer returning from checkout proves nothing.
- **One invoice per order.** The `Idempotency-Key` is `shopify-<shop>-order-<order id>`, and the app keeps a record per order, so a webhook Shopify delivers twice (or retries after a timeout) never creates a second invoice.
- **Expired links** tag the order `dualpay-unpaid` and add a note. The order is not cancelled; the merchant decides.
- **Refunds** recorded in Shopify on a DualPay-paid order are sent to DualPay (`POST /v1/invoices/:id/refund`), which returns the tUSD8 from the payout address to the wallet that paid. DualPay refunds take no idempotency key, so the app records each Shopify refund before sending it and never sends it twice or retries it. `invoice.refunded` adds a note when the refund is confirmed on chain. The merchant must enable refunds once, under Account > Refunds in the DualPay dashboard (two signatures, no gas); until then the order note explains that DualPay refused the refund.
- **Webhooks set themselves up.** Saving the API key checks it and registers `<app url>/webhooks/dualpay?shop=<shop>` with DualPay (`POST /v1/webhook_endpoints`), keeping the signing secret. `shopify app dev` gives the app a new tunnel URL on every run, so the app re-registers its endpoint when it starts, when the merchant opens it, and when an order arrives, deleting the endpoint for the old URL.
- **Currency.** Customers pay tUSD8 at one tUSD8 per US dollar, so the store currency must be USD. Orders in any other currency, or presented to the customer in another currency, get no invoice: the app tags them `dualpay-unsupported-currency` and adds a note saying why.

## How it works

| Step | Code |
| --- | --- |
| Settings page (embedded admin, Polaris): API key, payment method name, link lifetime. Saving checks the key with `GET /v1/invoices?limit=1` and registers the webhook endpoint. | `app/routes/app._index.tsx`, `app/dualpay/connect.ts` |
| `orders/create`: if a payment gateway name matches the DualPay manual method, create an invoice for `total_outstanding` with `description` "Order #1001", `metadata` `{shopify_shop, shopify_order_id, order}` and `return_url` = the order status page. Then save it (app database), set order metafields `dualpay.invoice_id`, `dualpay.checkout_url`, `dualpay.status`, tag `dualpay-awaiting-payment` and add a note. | `app/routes/webhooks.orders.create.tsx`, `app/dualpay/orders.ts`, `app/dualpay/gateway.ts` |
| Checkout UI extension on `purchase.thank-you.block.render` and `customer-account.order-status.block.render`: asks the app for the order's link (authenticated with Shopify's session token) and shows **Complete payment** while it is unpaid. | `extensions/dualpay-payment-button`, `app/routes/api.payment-link.tsx` |
| `POST /webhooks/dualpay?shop=…`: verifies `DualPay-Signature` (HMAC-SHA256 of `<t>.<raw body>`, timing-safe, 5-minute tolerance, the scheme in `docs/API.md`), skips event ids already handled, then handles `invoice.paid`, `invoice.expired`, `invoice.refunded` and `ping`. Failures answer 500 so DualPay retries. | `app/routes/webhooks.dualpay.tsx`, `app/dualpay/dualpay-webhook.ts`, `app/dualpay/signature.ts` |
| `refunds/create`: sums the refund's successful refund transactions, records the Shopify refund, and sends that amount to DualPay once. | `app/routes/webhooks.refunds.create.tsx`, `app/dualpay/refunds.ts` |
| Uninstall deletes the shop's DualPay webhook endpoint and API key; `shop/redact` deletes its order and refund records. | `app/routes/webhooks.app.uninstalled.tsx`, `app/routes/webhooks.compliance.tsx` |

Apps cannot write to Shopify's order timeline, so the app writes its history (invoice created, paid with transaction link, expired, refunds) as timestamped lines in the order's **Notes**.

The extension needs the app's URL, which changes on every `shopify app dev` run. The app writes it to the shop metafield `dualpay.app_url` whenever it changes; the extension reads it from there. On the order status page the extension falls back to the order's own `dualpay.checkout_url` metafield if the app cannot be reached.

Built from Shopify's official template, [`Shopify/shopify-app-template-react-router`](https://github.com/Shopify/shopify-app-template-react-router) (React Router 7, `@shopify/shopify-app-react-router`, Prisma session storage, Polaris web components; MIT, see `LICENSE.md`). The checkout extension uses Preact and `@shopify/ui-extensions` 2026.10.

## Install on a development store and test

What only the owner can do is marked **(owner)**: it needs a Shopify login in a browser. Partner accounts and development stores are free.

You need Node 22.12 or newer, pnpm 9, a running DualPay server, a DualPay API key (create one under **Developers** in the DualPay dashboard), and a wallet with tUSD8 on the QDay Aevum testnet to pay.

1. **(owner) Create a Shopify Partner account** at https://partners.shopify.com, then a **development store**. Keep the store currency **US dollar (USD)** (Settings, General, Store currency).

2. **Install dependencies.** In the `apps/shopify` folder:

   ```bash
   pnpm install
   ```

   This folder is its own pnpm workspace (with the checkout extension) and has its own lockfile, separate from the repository's. The root `pnpm install` skips it.

3. **(owner) Start the app.** In the same folder:

   ```bash
   DUALPAY_API_BASE=http://localhost:3000 pnpm dev
   ```

   The Shopify CLI opens a browser to log in to your Partner account, asks to **create a new app** (name it "DualPay") and which development store to use, and writes the new `client_id` into `shopify.app.toml`. It then starts a Cloudflare tunnel, the app, and the extension, and keeps running. Press `p` to open the app: Shopify asks you to install it on the store and opens the DualPay settings page.

   `DUALPAY_API_BASE` is the DualPay server the app talks to. It defaults to `http://localhost:3000`, since there is no public hosted DualPay yet. DualPay delivers webhooks to the tunnel's public URL, so DualPay must be able to reach the internet.

4. **(owner) Allow what the app needs in the Partner Dashboard**, under Apps, DualPay, API access:
   - **Protected customer data access**: select *Protected customer data* with the reason "Store management"; leave Name, Email, Phone and Address unticked. Shopify requires this for apps that subscribe to order webhooks. Development stores do not need Shopify's review. If `pnpm dev` prints an error about `orders/create` and protected customer data, this is the fix; restart `pnpm dev` afterwards.
   - **Allow network access in checkout and account UI extensions**. Without it the **Complete payment** button cannot ask the app for the payment link.

5. **Connect DualPay.** On the DualPay settings page in the Shopify admin, paste your API key (`dp_test_…`) and click **Save**. It says "Connected" and shows the webhook URL (the tunnel URL plus `/webhooks/dualpay?shop=…`). The endpoint also appears under **Developers** in the DualPay dashboard.

6. **Create the payment method.** In the Shopify admin: Settings, Payments, Manual payment methods, **Create custom payment method**. Name it `Pay with tUSD8 (DualPay)` (or anything containing "DualPay", or the exact name set in the app). Under additional details, write something like: "After placing your order, click Complete payment on the next page to pay in tUSD8." Activate it.

7. **Add the Complete payment button.** Publish the extension once, in this folder: `pnpm exec shopify app deploy --allow-updates`. Then Settings, Checkout, **Customize**. Choose the **Thank you** page, click Add app block, pick **DualPay payment button**, and save. Do the same for **Order status**.

8. **Place an order** with **Pay with tUSD8 (DualPay)**. Within a few seconds:
   - the thank-you page shows **Complete your payment** with a **Complete payment** button;
   - the order in the admin is **Payment pending**, tagged `dualpay-awaiting-payment`, with a note naming the DualPay invoice and its link, and metafields `dualpay.invoice_id` and `dualpay.checkout_url`.

9. **Pay on testnet.** Click **Complete payment** and pay from a wallet on the QDay Aevum testnet. When the payment confirms, DualPay sends `invoice.paid`: the order becomes **Paid**, tagged `dualpay-paid`, with a note giving the payer and transaction link.

10. **Optional: refunds and expiry.** Enable refunds once under Account > Refunds in the DualPay dashboard. Then refund the order in Shopify (Refund, Refund manually): the order note says the refund was sent to DualPay, and `invoice.refunded` adds the confirmed transaction. To see expiry, set the link lifetime to 1 hour, place an order and don't pay: when `invoice.expired` arrives the order is tagged `dualpay-unpaid`.

### Troubleshooting

- **`pnpm dev` fails with "requires additional flags in non-interactive terminal environments"**: run it in a normal terminal. Without one, link the app first with `pnpm exec shopify app config link --client-id <Client ID>` and run `pnpm exec shopify app dev --store <store>.myshopify.com`.
- **`app config link` replaces `shopify.app.toml`** with the dashboard's bare copy, dropping the webhook subscriptions and `automatically_update_urls_on_dev`. Restore the file from git and set only `client_id` (don't commit it).
- **Orders get no invoice and the terminal shows no `DualPay: orders/create` line**: Shopify isn't delivering `orders/create`. The app subscribes each shop directly through the Admin API on startup and moves those subscriptions whenever the tunnel URL changes (the terminal logs `Shopify webhooks for … created …`). Every delivery is logged, including orders paid another way.
- **The app opens `example.com`**: Shopify is showing the released version instead of the dev preview. Restart `pnpm dev`.

If an order does not get a payment link, its note and tags say why: `dualpay-unsupported-currency`, `dualpay-error` (no API key, or DualPay refused the request), or no DualPay tag at all when the payment method name did not match. A refund that DualPay refused, or whose answer was lost, is tagged `dualpay-refund-failed` with a note saying what to do.

## Develop and test

In the `apps/shopify` folder:

```bash
pnpm test        # unit tests (Vitest), no Shopify or DualPay needed
pnpm typecheck   # app and extension
pnpm lint
pnpm build       # production build of the app
```

The unit tests replace the DualPay API with a fake behind `fetch` (`test/fakes.ts`, including `Idempotency-Key` replay and DualPay's error shape) and Shopify's Admin GraphQL with a fake store. They cover signature verification, amount matching, gateway and currency matching, idempotent invoice creation (redelivery, retry after a 5xx, lost local record), the `invoice.paid` path and its refusals (wrong amount, changed order total, unpaid invoice, other store's invoice, metadata that names another order, duplicates, bad or old signatures), expiry, refund notes, refunds sent once and never retried with each 409 explained, webhook endpoint registration across tunnel URL changes and the 10-endpoint limit, and the payment-link endpoint's states.

`pnpm exec shopify app build` builds the app and the extension without logging in.

### Database

Sessions and DualPay data are in Prisma, SQLite by default (`prisma/dev.sqlite`, created by `pnpm dev` through `prisma migrate deploy`). The app's tables are `DualPayShop` (API key, webhook endpoint id, URL and signing secret per shop), `DualPayOrder` (one invoice per order), `DualPayEvent` (handled DualPay event ids) and `DualPayRefund` (Shopify refunds sent to DualPay). They are not part of the web app's Drizzle migrations.

To use Postgres, set `provider = "postgresql"` and `url = env("DATABASE_URL")` in `prisma/schema.prisma`, delete `prisma/migrations`, and run `pnpm exec prisma migrate dev --name init` against the new database. The API key and signing secret are stored as plain text, like Shopify's own session tokens in the template: keep the database private.

## Limits and follow-ups

- Not yet run against a live Shopify store. Tested with unit tests, and the DualPay client and connect code against a local DualPay server (invoices, webhook endpoints, and a real signed `invoice.expired` delivery).
- Not deployed anywhere. Running it for real merchants needs a host with a persistent database (Postgres), a reachable DualPay server, `shopify app deploy` for the extension and configuration, and, for the Shopify App Store, Shopify's review.
- The **Order status** button uses `customer-account.order-status.block.render`, which works only with Shopify's new customer accounts (the default for new stores).
- An expired link is not renewed automatically. The merchant can create a new invoice in the DualPay dashboard and send it; the app does not track that invoice, so that payment does not mark the order paid automatically.
- An order edited after its invoice was created gets `dualpay-amount-mismatch` if paid, and is not marked paid.
- Refunds made on the DualPay invoice page add a note but are not recorded as Shopify refunds.
- If DualPay's answer to a refund request is lost (network error or 5xx), the app does not know whether the refund went out. It does not retry; the order note asks the merchant to check the invoice in the DualPay dashboard.
- `/api/payment-link` returns an order's checkout link to any checkout or customer-account session token from the same shop. A checkout link only lets someone pay that order's invoice to the merchant, so this exposes no funds.
