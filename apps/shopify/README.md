# DualPay for Shopify

**This is not a native Shopify payment gateway.** Only approved Shopify Payments Partners can add
an off-site payment method to checkout. This app works with a *manual payment method* instead.

## How it works

1. The merchant creates a manual payment method named `Pay with tUSD8 (DualPay)`.
2. A customer picks it at checkout. Shopify creates the order as unpaid.
3. The app receives the `orders/create` webhook (HMAC-verified), and for orders that used that
   method creates a DualPay invoice (order total, USD only, 1 tUSD8 = 1 USD).
4. The customer gets the pay link three ways: Shopify's invoice email with the link in the message;
   the thank-you and order status pages through the `dualpay-pay-link` UI extension; and a lookup
   page (`/find?shop=...`) the merchant can put in the method's payment instructions.
5. On DualPay's `invoice.paid` webhook (signature-verified) the app calls `orderMarkAsPaid` and
   appends the transaction hash to the order note. Expired invoices are tagged `dualpay-expired`.

## Setup on a development store

1. Create an app in the Shopify Dev Dashboard. Scopes: `read_orders`, `write_orders`. Redirect
   URL: `<APP_URL>/auth/callback`. Request protected customer data access for orders.
2. `cp .env.example .env` and fill it in. `SHOPIFY_APP_URL` must be public HTTPS (a tunnel works).
3. In the DualPay dashboard, set the merchant's webhook URL to `<APP_URL>/webhooks/dualpay`.
4. `pnpm --filter @dualpay/shopify start`, then open `<APP_URL>/auth?shop=<store>.myshopify.com`.
5. Create the manual payment method as shown on the post-install page.
6. Optional, for the on-page pay link: put the client id and URLs in `shopify.app.toml`, run
   `shopify app deploy`, add the "DualPay pay link" block to the Thank you and Order status pages
   in the checkout editor and set its "DualPay app URL" setting.

## Limitations

- The customer leaves Shopify's checkout with an unpaid order and pays afterwards.
- Shop access tokens live in `data/store.json` (git-ignored, mode 600), and the app is configured
  with one DualPay merchant. A production version needs a database and per-shop credentials.
- Refunds are made from the DualPay dashboard; they are not synced back to Shopify.
- Untested against a live store: see `docs/STATUS.md` in the repository root.
