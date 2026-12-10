# DualPay for WooCommerce

A WooCommerce payment gateway for DualPay. Customers pay the order total in tUSD8 on the QDay Aevum testnet, on DualPay's checkout page. The money goes straight to the store's payout address. DualPay never holds it.

- Works with the classic checkout and the block checkout, and with WooCommerce's order tables (HPOS).
- An order is marked paid only by DualPay: a signed `invoice.paid` webhook, or the order-received page asking `GET /v1/invoices/:id`. The invoice must be the order's own (`metadata.woocommerce_order_id`) and its amount must match the order total. A customer returning to the store proves nothing.
- Unpaid orders are cancelled when their payment link expires (`invoice.expired`).
- Refunds from the WooCommerce order screen call `POST /v1/invoices/:id/refund`, which sends the tUSD8 from the payout address back to the payer. `invoice.refunded` confirms it later. Refunds made outside WooCommerce, from the DualPay invoice page, are recorded in WooCommerce too.
- Saving the settings checks the API key and registers the store's webhook URL with `POST /v1/webhook_endpoints`, keeping the signing secret. There is nothing to copy except the API key.

The merchant install guide is [`dualpay-for-woocommerce/readme.txt`](dualpay-for-woocommerce/readme.txt).

- `dualpay-for-woocommerce/`: the plugin
- `./build.sh`: builds `dualpay-for-woocommerce.zip`, installable under Plugins > Add New > Upload Plugin. Git ignores the zip.
- `docker-compose.yml`, `setup.sh`: a WordPress and WooCommerce test store

## How it works

| Step | Code |
| --- | --- |
| Checkout creates an invoice for the order total (`Idempotency-Key` per order and attempt; a still-valid link for the same amount is reused) with `description`, `metadata` and `return_url`, and redirects to its `checkout_url`. | `WC_Gateway_DualPay::process_payment` |
| The order-received page asks DualPay for the invoice, says the payment is being confirmed and reloads until it is. | `DualPay_Orders::thankyou` |
| `POST /wp-json/dualpay/v1/webhook` verifies `DualPay-Signature`, skips events already handled (by event id), answers `ping`, and updates the order. | `DualPay_Webhook` |
| Refund from the order screen calls `POST /v1/invoices/:id/refund` once, never retried. A `409` such as `refund_not_authorized` becomes an order note that says what to do. | `WC_Gateway_DualPay::process_refund`, `DualPay_API::refund_error_message` |
| Saving the settings registers the webhook endpoint. | `WC_Gateway_DualPay::connect` |
| Block checkout registration, without a build step. | `DualPay_Blocks`, `assets/blocks.js` |

Orders are found from DualPay invoice ids stored as order meta (`_dualpay_invoice`, one row per invoice the order had), so an earlier link paid late still matches its order. WooCommerce refunds keep their refund transaction (`_dualpay_refund_tx`), which is how `invoice.refunded` is matched to them.

**Currency:** the order total is charged 1:1 in tUSD8, so the gateway is offered only when the store currency is USD.

**API base URL:** the setting, else the `DUALPAY_API_BASE` constant in `wp-config.php`, else `http://localhost:3000`. http is allowed, for local testing.

**Webhook URL:** `rest_url( 'dualpay/v1/webhook' )`, unless the `DUALPAY_WEBHOOK_URL` constant is set, for when DualPay reaches the store at another address.

## Test store

Run DualPay first, on your computer at `http://localhost:3000`. Create an API key on the Developers page of its dashboard. Then, in this folder:

```sh
docker compose up -d
DUALPAY_API_KEY=dp_test_... docker compose run --rm cli /setup.sh
```

`setup.sh` configures the gateway and connects it, which registers `http://localhost:8088/wp-json/dualpay/v1/webhook` with DualPay.

- Shop: http://localhost:8088/shop/ (the block checkout), and http://localhost:8088/classic-checkout/ for the classic one.
- Admin: http://localhost:8088/wp-admin (`admin` / `admin`).
- `DUALPAY_API_BASE` defaults to `http://host.docker.internal:3000`, which is how WordPress in Docker reaches your computer.
- If DualPay itself runs in Docker, it cannot reach `localhost:8088`. Add `DUALPAY_WEBHOOK_URL=http://host.docker.internal:8088/wp-json/dualpay/v1/webhook` to the setup command.

To refund from the WooCommerce admin, enable refunds once under Account > Refunds in the DualPay dashboard (two signatures, no gas).

Stop the store with `docker compose down`, or `docker compose down -v` to delete its data too.

## Test

Unit tests for signatures, amounts and API errors, with the store running:

```sh
docker compose run --rm cli php wp-content/plugins/dualpay-for-woocommerce/tests/run.php
```

Or with any PHP 8.1+:

```sh
docker run --rm -v "$PWD/dualpay-for-woocommerce:/plugin:ro" -w /plugin php:8.2-cli php tests/run.php
```
