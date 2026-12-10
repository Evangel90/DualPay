DualPay for Shopify lets customers pay an order in tUSD8. It works through a manual payment method: the customer places the order, clicks **Complete payment** on the next page, and pays on DualPay's checkout page. When the payment is confirmed, the app marks the order as paid.

> This is not a native Shopify payment gateway. Shopify only lets approved payments partners add a payment method inside checkout. The customer leaves checkout with an unpaid order and pays afterwards.

- The order total is charged 1:1 in tUSD8, so the store currency must be US Dollar (USD). Orders in other currencies are tagged `dualpay-unsupported-currency` and get no pay link.
- Orders are marked paid only when DualPay's signed webhook arrives and its amount matches the order.
- The app keeps its history in the order note: the invoice, the payment and its transaction link, and refunds.
- An order whose invoice expires is tagged `dualpay-unpaid`. It is not cancelled. Invoices stay open for 24 hours by default; you can set 1 to 168 hours.
- A refund you record in Shopify is sent to DualPay, which returns the tUSD8 to the customer's wallet.

## Before you start

- **A Shopify Partner account** and a development store. Both are free.
- **A DualPay account** with an API key. Create the key under **Developers** in the [dashboard](/dashboard/developers).
- **Node 22.12 or newer and pnpm 9.** The app uses the Shopify CLI, which installs with the app.
- The DualPay source code. The app lives in `apps/shopify` and is not in the Shopify App Store.

## Set it up

### 1. Install and start the app

```bash
cd apps/shopify
pnpm install
DUALPAY_API_BASE=http://localhost:3000 pnpm dev
```

`apps/shopify` has its own lockfile, so the root `pnpm install` skips it.

`DUALPAY_API_BASE` is the address of your DualPay server. It defaults to `http://localhost:3000`.

`pnpm dev` runs the Shopify CLI. It asks you to log in, create an app named "DualPay" and pick your development store. Then it starts a public tunnel and the app. Leave it running and press `p` to install the app on the store.

### 2. Allow what the app needs

In the Partner Dashboard, open your app's **API access** page and:

- Request **protected customer data** access, with the reason "Store management". Leave name, email, phone and address unticked. Shopify needs this for order webhooks.
- Allow **network access in checkout and account UI extensions**. The **Complete payment** button needs it.

Restart `pnpm dev` afterwards.

### 3. Connect DualPay

Open the app in your Shopify admin. Paste your DualPay API key and click **Save**.

The app checks the key and adds its own webhook endpoint to your DualPay account. You don't need to set a webhook URL or copy a signing secret. The endpoint shows under **Developers** in the dashboard. When the tunnel address changes, the app replaces its endpoint by itself.

### 4. Create the manual payment method

In your Shopify admin, go to **Settings**, **Payments**, **Manual payment methods**, **Create custom payment method**.

- **Name:** `Pay with tUSD8 (DualPay)`. Any name with the word "DualPay" works, or the exact name set in the app.
- **Additional details:** for example, "After placing your order, click Complete payment on the next page to pay in tUSD8."

### 5. Add the Complete payment button

1. Publish the extension once: run `pnpm exec shopify app deploy --allow-updates` in `apps/shopify`.
2. Go to **Settings**, **Checkout**, **Customize**.
3. Add the **DualPay payment button** block to the **Thank you** page, then to the **Order status** page. Save.

### 6. Take a test order

Place an order and choose **Pay with tUSD8 (DualPay)**. The thank-you page shows **Complete payment**. Pay from a wallet on the QDay Aevum testnet. The order is then marked as paid and tagged `dualpay-paid`.

## Questions

### Why is the order unpaid at first?

A manual payment method creates the order before any money moves. The app creates a DualPay invoice when Shopify reports the new order, and the order becomes paid when that invoice is paid.

### How do I refund an order?

First enable refunds once: in the DualPay dashboard open **Account > Refunds** and click **Enable refunds** (two signatures, no gas). Then refund the order in Shopify as usual. The app sends the refund to DualPay once and never retries it. The order note says when it is confirmed, or why DualPay refused it.

You can also refund from the invoice page in the DualPay dashboard. The order gets a note, but Shopify does not record the refund, so record it on the order yourself.

### What are the limits of this app?

- It has been tested with Shopify mocked, and its DualPay code against a local DualPay server. It has not yet been run against a live development store.
- The **Order status** button needs Shopify's new customer accounts, the default for new stores.
- An expired pay link is not renewed. Create a new invoice in the DualPay dashboard and send it to the customer, then mark the order paid yourself.
- An order edited after its invoice was created is tagged `dualpay-amount-mismatch` when paid, and is not marked paid.
- The app keeps its data in a local SQLite database. A production version needs a hosted database and a DualPay server the tunnel or host can reach.
