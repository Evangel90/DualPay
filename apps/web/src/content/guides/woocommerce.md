DualPay adds a payment method to your WooCommerce checkout. Customers are sent to DualPay's checkout page and pay the order total in tUSD8. The money goes straight to your payout address. DualPay never holds it.

- Works with the classic checkout and the block checkout.
- Orders are marked paid only when DualPay confirms the payment, never because a customer returned to your store. The amount must match the order total.
- Unpaid orders are cancelled when their payment link expires.
- Refunds start from the WooCommerce order screen and go straight back to the customer's wallet.
- Saving the settings sets up webhooks for you. The API key is the only thing to copy.

## Before you start

- **WordPress 6.5 or newer**, **PHP 8.1 or newer** and **WooCommerce 8.5 or newer**.
- **Store currency: US Dollar (USD).** The order total is charged 1:1 in tUSD8, so the payment method is hidden for any other currency.
- **A DualPay server your WordPress server can reach**, and a store address DualPay can reach, so it can tell your store when an order is paid. Plain `http` works, so a local test store is fine.

## Set it up

### 1. Get an API key

Open the [dashboard](/dashboard/developers) and go to **Developers**. Create an API key and copy it. It starts with `dp_test_`.

### 2. Build the plugin zip

The plugin is not in the WordPress plugin directory. Build the zip from the DualPay source code:

```bash
cd plugins/woocommerce
./build.sh
```

It writes `dualpay-for-woocommerce.zip` in that folder.

### 3. Install it

In WordPress, go to **Plugins > Add New > Upload Plugin**. Choose the zip, then click **Install** and **Activate**.

### 4. Turn it on

Go to **WooCommerce > Settings > Payments > DualPay** and fill in:

| Setting | Value |
| --- | --- |
| **Enable** | Tick it. |
| **API base URL** | The address of your DualPay server, as your WordPress server reaches it. Leave it empty for `http://localhost:3000`. |
| **API key** | The key from step 1. |
| **Payment link lifetime (minutes)** | How long the customer has to pay. 5 to 10080, default 60. |

Click **Save changes**. The plugin checks the key and adds a webhook endpoint for your store in DualPay, at:

```text
https://your-store.example/wp-json/dualpay/v1/webhook
```

The settings page then says **Connected**. The endpoint is listed under **Developers** in the dashboard. You don't need to copy its signing secret, as the plugin keeps it.

### 5. Take a test payment

Add a product to your cart and check out with **Pay with tUSD8 (DualPay)**. Pay from a wallet on the QDay Aevum testnet. After paying, the customer returns to the order page, which updates by itself once the payment is confirmed.

## What happens to an order

| Event | Result in WooCommerce |
| --- | --- |
| Customer places the order | An invoice is created, the order is **Pending payment**, and the customer goes to the checkout page. |
| `invoice.paid` arrives | The payment is completed, with the transaction hash as the transaction ID. If the amount does not match the order total, the order is put **On hold** for you to check. |
| `invoice.expired` arrives | The order is cancelled and its stock is released. |
| You refund in WooCommerce | DualPay submits the refund on-chain and the transaction is added as an order note. |
| `invoice.refunded` arrives | The refund is confirmed in an order note. A refund made from the DualPay invoice page is recorded in WooCommerce too. |

## A local test store

The repository includes a WordPress and WooCommerce test store in Docker. Start DualPay first and create an API key. Then:

```bash
cd plugins/woocommerce
docker compose up -d
DUALPAY_API_KEY=dp_test_... docker compose run --rm cli /setup.sh
```

The setup script turns the plugin on and connects it, which adds the webhook endpoint `http://localhost:8088/wp-json/dualpay/v1/webhook`. If DualPay itself runs in Docker, add `DUALPAY_WEBHOOK_URL=http://host.docker.internal:8088/wp-json/dualpay/v1/webhook` to the setup command.

The shop is at `http://localhost:8088/shop/` and the admin at `http://localhost:8088/wp-admin` (user `admin`, password `admin`). A classic checkout page is at `http://localhost:8088/classic-checkout/`.

## Questions

### When is an order marked paid?

When DualPay's signed `invoice.paid` webhook arrives, the invoice belongs to the order and the amount matches the order total. A request without a valid `DualPay-Signature` is rejected. If the webhook is late, the order page also asks DualPay for the invoice.

### What do I need to do before refunding from WooCommerce?

Enable API refunds. DualPay never holds your funds, so the refund is sent from your payout address. Open a paid invoice in the DualPay dashboard, connect the payout address, enter an allowance under **API refunds** and click **Enable API refunds**. Each refund uses up part of the allowance, so set it to cover the refunds you expect and raise it when it runs out. Without enough allowance a refund from WooCommerce fails with `refund_not_authorized`, and the order note says what to do. The [API reference](/docs#refunds) explains what that step approves.

### A refund failed. What now?

The order note gives the reason:

- **API refunds are not enabled**, or their allowance is used up: enable them as above, then refund again.
- **Not enough tUSD8**: add tUSD8 to your payout address, then refund again.
- **The refund contract would reject it**: an earlier refund may still be confirming. Wait a minute, then refund again.
- **DualPay did not confirm the refund**: it may still have been sent. Check the invoice in the dashboard before refunding again. WooCommerce never retries a refund by itself.

### The settings page says "Not connected"

The plugin could not add its webhook endpoint. Check the API base URL and the key, and that DualPay can reach your store's address. An account can have 10 endpoints added this way. Delete ones you no longer use under **Developers**, then save again.

### Why is the payment method missing at checkout?

The store currency is not USD, or the API key setting is empty.
