DualPay for Shopify lets customers pay an order in tUSD8. It works through a manual payment method: the customer places the order, gets a pay link, and pays on DualPay's checkout page. When the payment is confirmed, the app marks the order as paid.

> This is not a native Shopify payment gateway. Shopify only lets approved payments partners add a payment method inside checkout. The customer leaves checkout with an unpaid order and pays afterwards.

- The order total is charged 1:1 in tUSD8, so the store currency must be US Dollar (USD).
- Orders are marked paid only when DualPay's signed webhook arrives.
- The transaction hash is written to the order note.
- An order whose invoice expires is tagged `dualpay-expired`. Invoices stay open for 24 hours.

## Before you start

- **A Shopify development store** and an app created in the Shopify Dev Dashboard.
- **A DualPay account** with an API key. Create the key under **Developers** in the [dashboard](/dashboard/developers).
- **A public HTTPS address** for the app. A tunnel works while you test.
- The DualPay source code. The app lives in `apps/shopify` and is not in the Shopify App Store.

## Set it up

### 1. Create the app in Shopify

In the Shopify Dev Dashboard, create an app with these settings:

- Scopes: `read_orders` and `write_orders`.
- Redirect URL: `<APP_URL>/auth/callback`, where `<APP_URL>` is the app's public address.
- Request protected customer data access for orders.

### 2. Configure the app

```bash
cd apps/shopify
cp .env.example .env
```

Fill in `.env`:

| Variable | Value |
| --- | --- |
| `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` | From your app's settings in the Dev Dashboard. |
| `SHOPIFY_APP_URL` | The app's public HTTPS address. |
| `SHOPIFY_PAYMENT_METHOD_NAME` | The exact name of the manual payment method. Default: `Pay with tUSD8 (DualPay)`. |
| `DUALPAY_BASE_URL` | The address of your DualPay server. |
| `DUALPAY_API_KEY` | Your DualPay API key. |
| `DUALPAY_WEBHOOK_SECRET` | The signing secret from **Developers** in the DualPay dashboard. |

### 3. Point DualPay's webhook at the app

In the DualPay dashboard, open **Developers** and set the webhook endpoint URL to:

```text
<APP_URL>/webhooks/dualpay
```

### 4. Start the app and install it

```bash
pnpm install
pnpm --filter @dualpay/sdk build
pnpm --filter @dualpay/shopify start
```

Then open `<APP_URL>/auth?shop=<your-store>.myshopify.com` and approve the install. The page you land on shows the last step.

### 5. Create the manual payment method

In your Shopify admin, go to **Settings → Payments → Manual payment methods → Create custom payment method**.

- **Name:** `Pay with tUSD8 (DualPay)`. It must match `SHOPIFY_PAYMENT_METHOD_NAME` exactly.
- **Payment instructions:** paste the text the install page gives you. It includes a lookup page, `<APP_URL>/find?shop=<your-store>.myshopify.com`, where a customer can find their pay link again.

### 6. Show the pay link on the order pages (optional)

The `dualpay-pay-link` extension shows the pay link on the Thank you and Order status pages.

1. Put your client ID and URLs in `apps/shopify/shopify.app.toml`.
2. Install the Shopify CLI, then run `shopify app deploy` in `apps/shopify`. This step has not been run against a real store, and the extension's own dependencies (`@shopify/ui-extensions`, `preact`) are not yet declared in the repository, so expect to add them.
3. In the checkout editor, add the **DualPay pay link** block to the Thank you and Order status pages.
4. Set the block's **DualPay app URL** setting to `<APP_URL>`.

### 7. Take a test order

Place an order and choose **Pay with tUSD8 (DualPay)**. The customer gets the pay link in Shopify's invoice email, and on the order pages if you added the block. Pay it from a wallet on the QDay Aevum testnet. The order is then marked as paid.

## Questions

### Why is the order unpaid at first?

A manual payment method creates the order before any money moves. DualPay creates an invoice for it when Shopify reports the new order, and the order becomes paid when that invoice is paid.

### How do I refund an order?

Refund the invoice from the DualPay dashboard, under **Payments**. Refunds are not synced back to Shopify, so record the refund on the Shopify order yourself.

### What are the limits of this app?

- It keeps shop access tokens in a local file, `data/store.json`, and is configured with one DualPay merchant. A production version needs a database and per-shop credentials.
- It has been tested with Shopify and DualPay mocked, and has not yet been run against a live development store.
