=== DualPay for WooCommerce ===
Contributors: dualpay
Tags: crypto, payments, stablecoin, checkout
Requires at least: 6.5
Tested up to: 6.8
Requires PHP: 8.1
Stable tag: 0.2.0
License: MIT

Accept tUSD8 on the QDay Aevum testnet. The order total goes straight to your own payout address.

== Description ==

DualPay adds a payment method to your WooCommerce checkout. Customers are sent to DualPay's checkout page and pay the order total in tUSD8 from their wallet. The money goes straight to your DualPay payout address, in the same transaction. DualPay never holds it.

* Works with the classic checkout and the block checkout.
* Orders are marked paid only when DualPay confirms the payment on-chain, never because a customer returned to your store.
* Unpaid orders are cancelled when the payment link expires.
* Refund from the order screen: DualPay sends the tUSD8 from your payout address back to the customer's wallet. The order gets a note when the refund is confirmed.

**Testnet only.** DualPay runs on the QDay Aevum testnet. Payments use test tokens with no value.

== Installation ==

1. Get an API key: open your DualPay dashboard, go to Developers and click Create API key.
2. In WordPress, go to Plugins > Add New > Upload Plugin, choose the zip, then Install and Activate.
3. Go to WooCommerce > Settings > Payments > DualPay. Tick Enable, enter the API base URL of your DualPay server, paste the API key and save. The plugin checks the key and sets up webhooks for your store.
4. Your store currency must be US dollar (USD). The order total is charged 1:1 in tUSD8.

DualPay must be able to reach your store's address to tell it when an order is paid. http works, so a local test store is fine.

== Frequently Asked Questions ==

= When is an order marked paid? =

When DualPay's invoice.paid webhook arrives with a valid signature, the invoice belongs to the order and the amount matches the order total. This usually takes a few seconds after the customer pays. The order-received page also asks DualPay for the invoice, in case the webhook is late. If the amount does not match, the order is put on hold for you to check.

= What do I need to do before refunding from WooCommerce? =

Enable API refunds once. DualPay never holds your funds, so a refund is sent from your payout address. Open a paid invoice in the DualPay dashboard, connect your payout address, enter an allowance under API refunds and click Enable API refunds. Until then a refund from WooCommerce fails, and the order note says what to do.

= What happens to an order the customer never pays? =

It stays Pending payment until its payment link expires (60 minutes by default, set under Payment link lifetime), then it is cancelled and any held stock is released.

== Changelog ==

= 0.2.0 =
* Webhooks are set up automatically when you save the settings. There is no signing secret to copy.
* Payments are checked against the order's total and invoice. The order-received page waits for confirmation.
* Refunds are confirmed by invoice.refunded, and refunds made outside WooCommerce are recorded.

= 0.1.0 =
* First release.
