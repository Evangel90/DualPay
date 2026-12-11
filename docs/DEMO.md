# Live demo script (about 5 minutes)

## Before the demo

- DualPay running: the live deployment at https://dualpay.up.railway.app, or locally with `docker compose up`.
  Contracts deployed, relayer funded with tQDAY.
- Three browser profiles or wallets on Aevum (chain 44005):
  **merchant** (payout address), **customer** (holds tUSD8), **owner** (holds tUSD8 and tQDAY).
- Merchant account created at `/signup` (Google or a passkey, through Privy); API key copied.
- Refunds enabled under Dashboard > Account > Refunds (two signatures, no gas).
- Webhook receiver running, with its URL saved under Dashboard > Webhooks:
  `WEBHOOK_SECRET=whsec_... node examples/webhook-receiver.mjs`
- WooCommerce test store up (`plugins/woocommerce`), configured with a second merchant's key.
- Terminals ready with `APP_URL`, `DUALPAY_API_KEY`, `AGENT_PRIVATE_KEY`, `AGENT_WALLET_ADDRESS`.

## 1. One invoice, two doors (30 s)

Say: "A merchant makes one API call. The invoice has a page for people and a URL for agents."

```sh
curl -s -X POST $APP_URL/v1/invoices -H "Authorization: Bearer $DUALPAY_API_KEY" \
  -H "Idempotency-Key: demo-1" -d '{"amount":"12.50","description":"Demo order"}' | jq '{id,status,checkout_url,pay_url}'
```

Show the invoice appear in the dashboard as `pending`.

## 2. A person pays (60 s)

Open `checkout_url` as the customer. Point out the merchant name, amount and countdown.
Connect the wallet, click **Pay 12.50 tUSD8**, sign once. No gas, no approval transaction.

Show: the success state, the receipt with the explorer link, the dashboard flipping to `paid`,
and the `invoice.paid` line in the webhook receiver terminal.

Say: "The money went from the customer to the merchant in one transaction. DualPay never held it."

## 3. An agent pays the same kind of invoice over x402 (60 s)

Create a second invoice for 3.00 and copy its `pay_url`.

```sh
curl -si $PAY_URL | head -5          # 402 Payment Required + PAYMENT-REQUIRED header
pnpm --filter @dualpay/examples agent-pay $PAY_URL
```

Walk through the output: the 402, the requirements, the wallet policy line, the signed retry, the
receipt and transaction hash. Open the transaction in the explorer: the payer is the AgentWallet
contract.

## 4. The agent is stopped by its on-chain limit (45 s)

Open Dashboard > Agent wallet as the owner. Show cap, daily limit, spend bar, allowlist.
Create an invoice above the per-payment cap and run the agent again:

```sh
pnpm --filter @dualpay/examples agent-pay $BIG_PAY_URL
# -> 402 spending_policy_violation ... blocked on-chain by wallet policy: OverPerPaymentCap
```

Say: "That refusal came from the contract, not from our server or SDK."
Optional: click **Revoke agent**, run it again, show `AgentRevoked`.

## 5. WooCommerce end to end (60 s)

In the test store, add the T-shirt to the cart, choose **Pay with tUSD8 (DualPay)**, place the
order. You land on the hosted checkout; pay. You are returned to the order-received page.

In WP admin show the order: status Processing, transaction ID = the tx hash, order notes.
Then refund 1.50 from the order screen and show the refund note with its transaction hash.

## 6. Refund and close (30 s)

Back in the DualPay dashboard, open the first invoice and click **Refund**. DualPay's relayer sends it from
the payout wallet, which holds no gas.
Show the status change to `refunded` and the `invoice.refunded` webhook.

Then Account > Withdraw: send some of the takings to another address with one signature. The payout wallet
still holds no gas; the relayer submits the transfer.

Shopify, if a dev store is connected: place an order with the manual method, show the pay link
on the thank-you page, pay, and show the order marked as paid with the tx hash in its note.

## Fallbacks if something misbehaves

- Wallet will not connect: use the agent script for payment and show the checkout page's receipt.
- Testnet slow: invoices stay `pending` until confirmed; the checkout page keeps polling.
- Faucet dry: keep spare tUSD8 in the owner wallet and transfer it.
- Testnet stalled (it has stopped producing blocks for minutes at a time): play the recorded walkthrough,
  [`demo/DualPay-demo.mp4`](../demo/DualPay-demo.mp4).
