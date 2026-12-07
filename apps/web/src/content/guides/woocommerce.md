DualPay adds a payment method to your WooCommerce checkout. Customers are sent to DualPay's checkout page and pay the order total in tUSD8. The money goes straight to your payout address. DualPay never holds it.

- Works with the classic checkout and the block checkout.
- Orders are marked paid when DualPay's signed webhook arrives, with the transaction hash as the transaction ID. The order-received page also checks the invoice once, in case the webhook is late.
- Unpaid orders are cancelled when their invoice expires.
- Refunds start from the WooCommerce order screen.

## Before you start

- **WordPress 6.4 or newer**, **PHP 7.4 or newer** and **WooCommerce 8.0 or newer**.
- **Store currency: US Dollar (USD).** The order total is charged 1:1 in tUSD8, so the payment method is hidden for any other currency.
- **A DualPay server your WordPress server can reach**, and a store address DualPay can reach, so it can tell your store when an order is paid.

## Set it up

### 1. Get an API key and the signing secret

Open the [dashboard](/dashboard/developers) and go to **Developers**. Create an API key and copy it. Copy the webhook signing secret too. It starts with `whsec_`.

### 2. Build the plugin zip

The plugin is not in the WordPress plugin directory. Build the zip from the DualPay source code:

```bash
cd plugins/woocommerce
./build.sh
```

It writes `dualpay-for-woocommerce.zip` in that folder.

### 3. Install it

In WordPress, go to **Plugins → Add New → Upload Plugin**. Choose the zip, then click **Install** and **Activate**.

### 4. Turn it on

Go to **WooCommerce → Settings → Payments → DualPay (tUSD8)** and fill in:

| Setting | Value |
| --- | --- |
| **Enable/Disable** | Tick it. |
| **API base URL** | The address of your DualPay server, as your WordPress server reaches it. |
| **API key** | The key from step 1. |
| **Webhook signing secret** | The secret from step 1. |
| **Time to pay (minutes)** | How long an order's invoice stays open. 5 to 10080, default 60. |

### 5. Point DualPay's webhook at your store

In the DualPay dashboard, under **Developers**, set the webhook endpoint URL to:

```text
https://your-store.example/wp-json/dualpay/v1/webhook
```

### 6. Take a test payment

Add a product to your cart and check out with **Pay with tUSD8 (DualPay)**. Pay from a wallet on the QDay Aevum testnet. After paying, the customer returns to your order page.

## What happens to an order

| Event | Result in WooCommerce |
| --- | --- |
| Customer places the order | An invoice is created, the order is **On hold**, and the customer goes to the checkout page. |
| `invoice.paid` arrives | The payment is completed, with the transaction hash as the transaction ID. |
| `invoice.expired` arrives | The order is cancelled. |
| You refund in WooCommerce | DualPay submits the refund on-chain and the transaction hash is added as an order note. |
| You refund in the DualPay dashboard | The refund is recorded in WooCommerce too. |

## A local test store

The repository includes a WordPress and WooCommerce test store in Docker. Start DualPay first, and set its webhook endpoint URL to `http://localhost:8088/wp-json/dualpay/v1/webhook`. If DualPay itself runs in Docker, use `http://host.docker.internal:8088/wp-json/dualpay/v1/webhook` instead.

```bash
cd plugins/woocommerce
docker compose up -d
DUALPAY_API_KEY=dp_test_... DUALPAY_WEBHOOK_SECRET=whsec_... \
  docker compose run --rm cli /setup.sh
```

The shop is at `http://localhost:8088/shop/` and the admin at `http://localhost:8088/wp-admin` (user `admin`, password `admin`).

## Questions

### When is an order marked paid?

When DualPay's signed `invoice.paid` webhook arrives. A request without a valid `DualPay-Signature` is rejected. If webhooks cannot reach your site, the order-received page also checks the invoice once.

### What do I need to do before refunding from WooCommerce?

Enable API refunds. DualPay never holds your funds, so the refund is sent from your payout address. Open a paid invoice in the DualPay dashboard, connect the payout address, enter an allowance under **API refunds** and click **Enable API refunds**. Each refund uses up part of the allowance, so set it to cover the refunds you expect and raise it when it runs out. Without enough allowance a refund from WooCommerce fails with `refund_not_authorized`. The [API reference](/docs#refunds) explains what that step approves.

### Why is the payment method missing at checkout?

The store currency is not USD, or the API key setting is empty.
