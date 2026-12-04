=== DualPay for WooCommerce ===
Requires at least: 6.4
Requires PHP: 7.4
Stable tag: 0.1.0
License: MIT

Accept tUSD8 on the QDay Aevum testnet through DualPay's hosted checkout.

== Description ==

* Customers choose "Pay with tUSD8 (DualPay)" at checkout (classic or block checkout) and pay on DualPay's hosted page.
* The order is put on hold, then completed when DualPay's signed `invoice.paid` webhook arrives. The transaction hash is stored as the order's transaction ID.
* Unpaid orders are cancelled when the invoice expires.
* Refunds from the WooCommerce admin are sent on-chain through DualPay's refund API.

Currency: tUSD8 is charged 1:1 with the order total, so the gateway is only offered when the store currency is USD.

== Setup ==

1. Install and activate the plugin, then open WooCommerce > Settings > Payments > DualPay.
2. Enter the API base URL of your DualPay server and an API key from the DualPay dashboard.
3. In the DualPay dashboard, under Webhooks, set the endpoint to the URL shown in the plugin settings and copy the signing secret into the plugin.
4. To refund from WooCommerce, enable API refunds once from a paid invoice in the DualPay dashboard.
