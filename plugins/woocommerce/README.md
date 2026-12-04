# DualPay for WooCommerce

Payment gateway that sends customers to DualPay's hosted checkout to pay in tUSD8.

- `dualpay-for-woocommerce/` — the plugin
- `./build.sh` — builds `dualpay-for-woocommerce.zip`, installable under Plugins > Add New > Upload
- `docker-compose.yml`, `setup.sh` — a WordPress + WooCommerce test store

## Behaviour

| Event | Result |
| --- | --- |
| Customer places order | Invoice created, order `on-hold`, redirect to hosted checkout |
| `invoice.paid` webhook | `payment_complete()` with the tx hash as transaction ID |
| `invoice.expired` webhook | Order cancelled |
| Refund in WooCommerce admin | `POST /v1/invoices/:id/refund`; tx hash added as an order note |
| Refund made in the DualPay dashboard | Mirrored as a WooCommerce refund via `invoice.refunded` |

The webhook endpoint is `/wp-json/dualpay/v1/webhook`. Requests without a valid
`DualPay-Signature` are rejected. If webhooks cannot reach the site, the thank-you page also checks
the invoice once.

**Currency:** the order total is used as the tUSD8 amount, 1 tUSD8 = 1 USD. The gateway is hidden
unless the store currency is USD.

Works with the classic shortcode checkout and the block-based checkout.

## Test store

Start DualPay first (`docker compose up` in the repo root) and create a merchant whose webhook URL
is `http://host.docker.internal:8088/wp-json/dualpay/v1/webhook`.

```sh
cd plugins/woocommerce
docker compose up -d
DUALPAY_API_KEY=dp_test_... DUALPAY_WEBHOOK_SECRET=whsec_... \
  docker compose run --rm cli /setup.sh
```

Shop: http://localhost:8088/shop/ · Admin: http://localhost:8088/wp-admin (`admin` / `admin`).
`DUALPAY_API_BASE_URL` defaults to `http://host.docker.internal:3000`.

To refund from the WooCommerce admin, enable API refunds once from a paid invoice in the DualPay
dashboard.
