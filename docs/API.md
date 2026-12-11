# DualPay API reference

## Overview

DualPay lets a merchant create one invoice that can be paid two ways: by a person on a hosted checkout page, or by an AI agent over x402. Both settle in tUSD8 on the QDay Aevum testnet (chain ID 44005), from the payer straight to the merchant's payout address. DualPay never holds the funds.

With the API you can:

- create invoices and read their status,
- let agents pay an invoice's pay URL,
- refund a paid invoice in full or in part,
- receive a signed webhook when an invoice is paid, expires or is refunded.

Examples use `http://localhost:3000` as the base URL. Replace it with the address of your DualPay server.

> DualPay runs on a testnet with test tokens. The contracts have not been audited.

## Quickstart

### 1. Get an API key

Sign up at [/signup](/signup) with Google or a passkey. You get a wallet to be paid in, or can choose one you already have. Signing up shows your first API key once, so copy it then. You can create more under **Developers** in the dashboard.

```bash
export DUALPAY_API_KEY=dp_test_...
```

### 2. Create an invoice

```bash
curl -X POST http://localhost:3000/v1/invoices \
  -H "Authorization: Bearer $DUALPAY_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1001" \
  -d '{"amount": "25.00", "description": "Order 1001"}'
```

The response is the invoice. Two of its fields are the two ways to pay it:

```json
{
  "id": "inv_c84ace72c2ec3c695f6bda72",
  "object": "invoice",
  "status": "pending",
  "amount": "25.00",
  "currency": "tUSD8",
  "checkout_url": "http://localhost:3000/pay/inv_c84ace72c2ec3c695f6bda72",
  "pay_url": "http://localhost:3000/v1/invoices/inv_c84ace72c2ec3c695f6bda72/pay"
}
```

### 3. Get it paid

Send a person to `checkout_url`. They connect a wallet and sign once.

Or give an agent `pay_url`. See [Agent checkout over x402](#agent-checkout-over-x402).

### 4. Check the invoice

```bash
curl http://localhost:3000/v1/invoices/inv_c84ace72c2ec3c695f6bda72 \
  -H "Authorization: Bearer $DUALPAY_API_KEY"
```

`status` is `paid` once the payment is confirmed, and `payment` holds the payer and the transaction hash.

### 5. Receive webhooks

Save your endpoint URL under **Developers** in the dashboard. DualPay then posts `invoice.paid` to it. See [Webhooks](#webhooks).

## Authentication

Merchant routes take an API key as a bearer token:

```text
Authorization: Bearer dp_test_...
```

- Keys start with `dp_test_`. Create, rotate and revoke them under **Developers** in the dashboard.
- DualPay stores only a SHA-256 hash of each key, so a key cannot be shown again after it is created.
- Rotating a key issues a new one. **Rotate (24 h overlap)** keeps the old key working for 24 hours; **Rotate now** stops it at once.
- Revoking a key stops it at once.

A request without a key gets `401 unauthenticated`. A wrong, revoked or expired key gets `401 invalid_api_key`.

The agent pay URL, `GET /v1/invoices/:id/pay`, takes no API key. Anyone who holds the URL may pay the invoice.

## Requests and responses

- Request and response bodies are JSON.
- Amounts are decimal strings in tUSD8 with at most 6 decimal places, such as `"12.50"`. A body that is not valid JSON gets `400 invalid_json`.
- Times are ISO 8601 strings in UTC, such as `"2026-12-07T10:15:00.000Z"`.
- Addresses and transaction hashes are `0x` hex strings.
- Every object has an `object` field: `invoice`, `refund`, `receipt` or `list`.

## Errors

Errors use the HTTP status and a JSON body with a stable `code`:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "amount must be a decimal string with at most 6 decimal places, e.g. \"12.50\""
  }
}
```

Some errors add fields next to `code` and `message`. `refund_not_authorized`, for example, adds `operator`, `router` and `allowance`.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_json` | The body is not valid JSON. |
| 400 | `invalid_request` | A field is missing, malformed or out of range. The message names the field. |
| 401 | `unauthenticated` | No API key was sent. |
| 401 | `invalid_api_key` | The key is wrong, revoked or expired. |
| 404 | `not_found` | No invoice with that ID, or it belongs to another merchant. |
| 409 | `too_many_webhook_endpoints` | The account already has 10 endpoints added through the API. |
| 409 | `idempotency_key_reused` | The `Idempotency-Key` was already used with a different body. |
| 409 | `invoice_not_refundable` | Only `paid` and `partially_refunded` invoices can be refunded. |
| 409 | `refund_not_authorized` | API refunds are not enabled for the payout address. |
| 409 | `insufficient_merchant_balance` | The payout address does not hold enough tUSD8 to refund. |
| 409 | `refund_rejected` | The contract would reject the refund, for example because an earlier refund is still confirming. `contract_error` names the reason when known. |
| 409 | `invoice_not_payable` | The invoice is no longer `pending`. |
| 409 | `payment_in_progress` | Another payment for this invoice is being settled. |
| 410 | `invoice_expired` | The invoice expired before it was paid. |
| 500 | `internal_error` | Something went wrong on the server. |
| 502 | `settlement_failed` | The settlement transaction reverted on-chain. |
| 503 | `relayer_unavailable` | The server has no relayer key, so it cannot submit transactions. |

A payment that fails a check on the pay URL comes back as `402` with its own codes, listed under [Payment errors](#payment-errors). The pay URL can also return `invoice_not_payable`, `payment_in_progress`, `invoice_expired`, `settlement_failed` and `relayer_unavailable` from the table above, with the status shown there.

Merchant routes also accept the dashboard's session cookie, which is how the dashboard calls them.

## Idempotency

Send an `Idempotency-Key` header with `POST /v1/invoices` so that a retried request cannot create a second invoice.

- The key is any string of at most 255 characters, such as your order number. It is scoped to your account.
- A repeat with the same key and the same body returns the first invoice with status `200` and the header `Idempotent-Replayed: true`. The first call returns `201`.
- A repeat with the same key and a different body returns `409 idempotency_key_reused`. Bodies are compared after defaults are applied, so leaving out `expires_in` equals sending 1800. Amounts are compared as written: `"25.0"` and `"25.00"` differ.

## Pagination

`GET /v1/invoices` returns the newest invoices first.

| Parameter | Meaning |
| --- | --- |
| `limit` | How many to return. 1 to 100, default 20. |
| `starting_after` | An invoice ID. Returns the invoices created before that one. An unknown ID gets `404 not_found`. |
| `status` | Only invoices with this status. |

The response is a list object. When `has_more` is true, pass the last invoice's `id` as `starting_after` to get the next page.

```json
{
  "object": "list",
  "data": [{ "id": "inv_c84ace72c2ec3c695f6bda72", "object": "invoice" }],
  "has_more": false
}
```

## Invoices

### The invoice object

```json
{
  "id": "inv_c84ace72c2ec3c695f6bda72",
  "object": "invoice",
  "status": "paid",
  "amount": "25.00",
  "amount_base_units": "25000000",
  "currency": "tUSD8",
  "description": "Order 1001",
  "metadata": { "order": "1001" },
  "merchant": { "name": "Demo Store", "address": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" },
  "return_url": "https://shop.example/thanks",
  "created_at": "2026-12-07T10:00:00.000Z",
  "expires_at": "2026-12-07T10:30:00.000Z",
  "checkout_url": "http://localhost:3000/pay/inv_c84ace72c2ec3c695f6bda72",
  "pay_url": "http://localhost:3000/v1/invoices/inv_c84ace72c2ec3c695f6bda72/pay",
  "payment": {
    "payer": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    "tx_hash": "0x4ee3ba03...",
    "paid_at": "2026-12-07T10:04:12.000Z",
    "explorer_url": "https://explorer-test.qday.info/tx/0x4ee3ba03..."
  },
  "refunded_amount": "0.00",
  "chain": {
    "chain_id": 44005,
    "router": "0x...",
    "token": "0x456569838f1d43009A91ebA4263147Afd7233483",
    "invoice": { "id": "0x...", "merchant": "0x3C44...", "amount": "25000000", "expiry": 1796639400 },
    "voucher": "0x..."
  }
}
```

| Field | Meaning |
| --- | --- |
| `id` | The invoice ID, starting with `inv_`. |
| `status` | See [Invoice statuses](#invoice-statuses). |
| `amount` | The amount in tUSD8, as a decimal string. |
| `amount_base_units` | The same amount in the token's base units (6 decimals). |
| `merchant` | The merchant's name and the payout address the invoice pays. The address is fixed when the invoice is created. |
| `return_url` | Where the checkout page sends the customer after paying, or `null`. |
| `expires_at` | When the invoice stops being payable. |
| `checkout_url` | The hosted checkout page, for a person. |
| `pay_url` | The x402 endpoint, for an agent. |
| `payment` | `null` until paid. Then the payer, transaction hash, time and explorer link. |
| `refunded_amount` | How much has been refunded so far. |
| `chain` | Everything a payer needs to call the `DualPayRouter` contract directly: the on-chain invoice and DualPay's signed voucher for it. |

### Create an invoice

`POST /v1/invoices`

| Field | Type | Meaning |
| --- | --- | --- |
| `amount` | string, required | Decimal tUSD8 amount, greater than zero, at most 6 decimal places. |
| `description` | string | Shown on the checkout page. At most 500 characters. |
| `metadata` | object | Your own key and value strings. At most 20 keys, keys up to 40 characters, values up to 500. |
| `return_url` | string | An `http` or `https` URL, at most 2000 characters. |
| `expires_in` | integer | Seconds until the invoice expires. 60 to 604800 (7 days). Default 1800 (30 minutes). |

```bash
curl -X POST http://localhost:3000/v1/invoices \
  -H "Authorization: Bearer $DUALPAY_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-42" \
  -d '{
    "amount": "12.50",
    "description": "Order 42",
    "return_url": "https://shop.example/thanks",
    "metadata": { "order": "42" },
    "expires_in": 3600
  }'
```

Returns `201` with the invoice.

### Retrieve an invoice

`GET /v1/invoices/:id`

```bash
curl http://localhost:3000/v1/invoices/inv_c84ace72c2ec3c695f6bda72 \
  -H "Authorization: Bearer $DUALPAY_API_KEY"
```

Returns the invoice, or `404 not_found`.

### List invoices

`GET /v1/invoices`

```bash
curl "http://localhost:3000/v1/invoices?status=paid&limit=50" \
  -H "Authorization: Bearer $DUALPAY_API_KEY"
```

See [Pagination](#pagination) for the parameters.

### Invoice statuses

| Status | Meaning |
| --- | --- |
| `pending` | Created and not yet paid. |
| `paid` | Paid in full. `payment` is set. |
| `expired` | The deadline passed without a payment. |
| `partially_refunded` | Part of the payment was refunded. |
| `refunded` | The whole payment was refunded. |

An invoice can be paid once. It counts as paid only after the chain confirms the payment, never on a browser's word. Invoices expire on chain time, after every block in which they could have been paid has been read.

## Agent checkout over x402

`GET /v1/invoices/:id/pay`

This is the invoice's `pay_url`. It follows the x402 version 2 message format: the requirements go out in a `PAYMENT-REQUIRED` header, the payment comes back in a `PAYMENT-SIGNATURE` header, and the result is returned in a `PAYMENT-RESPONSE` header. All three hold base64-encoded JSON. A `402` repeats the requirements in the response body; a `200` has the receipt in the body.

> DualPay settles payments through its own router contract, so its schemes are specific to DualPay. A stock x402 client that only knows the `exact` scheme will not find a scheme it supports. Use the [TypeScript SDK](#sdk) or the [MCP server](#ai-agents).

### The flow

1. `GET` the pay URL with no payment header. The reply is `402 Payment Required` with the requirements.
2. Sign a payment for one of the accepted schemes.
3. `GET` the pay URL again with the `PAYMENT-SIGNATURE` header. DualPay settles the payment on-chain and replies `200` with a receipt.

```text
GET /v1/invoices/inv_123/pay
-> 402 Payment Required
   PAYMENT-REQUIRED: base64({ x402Version: 2, resource, accepts: [ ... ] })

GET /v1/invoices/inv_123/pay
PAYMENT-SIGNATURE: base64({ x402Version: 2, accepted, payload })
-> 200 OK  { "object": "receipt", "tx_hash": "0x...", ... }
   PAYMENT-RESPONSE: base64({ success: true, transaction, network, payer, amount })
```

| Request | Reply |
| --- | --- |
| No payment header, invoice pending | `402` with the requirements. |
| No payment header, invoice already paid | `200` with the receipt. |
| Valid `PAYMENT-SIGNATURE` | `200` with the receipt and `PAYMENT-RESPONSE`. |
| A payment that fails a check | `402` with the requirements, an `error` and an `error_code`. |
| Invoice expired | `410 invoice_expired`. |

The older header name `X-PAYMENT` is also accepted in place of `PAYMENT-SIGNATURE`.

### Payment requirements

```json
{
  "x402Version": 2,
  "resource": {
    "url": "http://localhost:3000/v1/invoices/inv_123/pay",
    "description": "Order 1001",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "dualpay-authorization",
      "network": "eip155:44005",
      "amount": "25000000",
      "asset": "0x456569838f1d43009A91ebA4263147Afd7233483",
      "maxTimeoutSeconds": 1740,
      "payTo": "0x...router",
      "extra": {
        "name": "tUSD8",
        "version": "2",
        "assetTransferMethod": "eip3009",
        "primaryType": "ReceiveWithAuthorization",
        "nonce": "0x...invoice digest",
        "invoiceId": "inv_123",
        "expiresAt": 1796639400,
        "router": "0x...router",
        "invoiceDigest": "0x...",
        "invoice": { "id": "0x...", "merchant": "0x...", "amount": "25000000", "expiry": 1796639400 },
        "voucher": "0x..."
      }
    }
  ]
}
```

`amount` is in base units. `maxTimeoutSeconds` is the time left before the invoice expires. Every scheme's `extra` carries the invoice, its digest and DualPay's voucher.

### Schemes

`accepts` offers three schemes.

| Scheme | Who pays | What the agent sends |
| --- | --- | --- |
| `dualpay-authorization` | The agent's own tUSD8 balance. | An EIP-3009 `ReceiveWithAuthorization` signature. |
| `dualpay-agent-wallet` | An `AgentWallet` contract with on-chain limits. | A `PayIntent` signature from the agent key. |
| `dualpay-onchain` | Whoever sent the transaction. | The hash of a transaction that already paid the invoice. |

With the first two the agent only signs. DualPay's relayer submits the transaction and pays the gas.

**`dualpay-authorization`.** Sign the token's EIP-712 `ReceiveWithAuthorization` with `from` set to the payer, `to` set to the router (`payTo`), `value` set to `amount` and `nonce` set to `extra.nonce`, which is the invoice digest. The signing domain is `extra.name`, `extra.version`, the chain ID and the token address (`asset`). Because the nonce is the invoice digest, the signature cannot be spent on any other invoice.

```json
{
  "x402Version": 2,
  "accepted": { "scheme": "dualpay-authorization" },
  "payload": {
    "signature": "0x...65 bytes",
    "authorization": {
      "from": "0x...payer",
      "to": "0x...router",
      "value": "25000000",
      "validAfter": "0",
      "validBefore": "1796639400",
      "nonce": "0x...invoice digest"
    }
  }
}
```

**`dualpay-agent-wallet`.** Sign the EIP-712 message `PayIntent(bytes32 invoiceDigest)` with the agent key. The domain is name `DualPayAgentWallet`, version `1`, the chain ID and the wallet's address. The wallet contract checks its owner's limits when the relayer submits it.

```json
{
  "x402Version": 2,
  "accepted": { "scheme": "dualpay-agent-wallet" },
  "payload": { "wallet": "0x...AgentWallet", "signature": "0x...65 bytes" }
}
```

**`dualpay-onchain`.** Pay the router yourself with the data in `extra`, then present the transaction hash. DualPay waits for the transaction and requires an `InvoicePaid` event from the router for this invoice.

```json
{
  "x402Version": 2,
  "accepted": { "scheme": "dualpay-onchain" },
  "payload": { "transaction": "0x...32 bytes" }
}
```

### The receipt

```json
{
  "object": "receipt",
  "invoice_id": "inv_123",
  "status": "paid",
  "amount": "25.00",
  "currency": "tUSD8",
  "merchant": { "name": "Demo Store", "address": "0x3C44..." },
  "payer": "0x7099...",
  "tx_hash": "0x4ee3...",
  "explorer_url": "https://explorer-test.qday.info/tx/0x4ee3...",
  "paid_at": "2026-12-07T10:04:12.000Z",
  "network": "eip155:44005"
}
```

### Payment errors

When a payment fails a check, the reply is `402` again. The body is the requirements plus `error` (a message) and `error_code`, so the agent can correct the payment and retry. The `PAYMENT-RESPONSE` header holds `{ "success": false, "errorReason": "<code>", "transaction": "", "network": "eip155:44005" }`.

| `error_code` | Meaning |
| --- | --- |
| `invalid_payment` | The header is not base64 JSON, a field is missing or malformed, or `to`, `value` or `nonce` do not match the invoice. |
| `unsupported_scheme` | `accepted.scheme` is not one of the three schemes. |
| `invalid_signature` | The authorization was not signed by `from` for this invoice. |
| `authorization_not_yet_valid` | `validAfter` is not in the past. |
| `authorization_expired` | `validBefore` has passed or is less than 5 seconds away. |
| `insufficient_funds` | The payer does not hold enough tUSD8. |
| `settlement_rejected` | The contract would reject the payment for another reason. |
| `spending_policy_violation` | An agent wallet refused the payment. See below. |
| `transaction_not_found` | The presented transaction was not found or is not mined yet. |
| `transaction_reverted` | The presented transaction reverted. |
| `payment_not_found` | The transaction does not pay this invoice, or a different account paid it. |

An agent wallet that refuses a payment adds the name of the contract error and its arguments:

```json
{
  "x402Version": 2,
  "error": "The contract function \"payWithSignature\" reverted.",
  "error_code": "spending_policy_violation",
  "policy_error": "OverPerPaymentCap",
  "policy_args": ["8000000", "5000000"]
}
```

The reply also carries `resource` and `accepts` as usual. `policy_error` is usually one of `OverPerPaymentCap`, `OverDailyLimit`, `MerchantNotAllowed`, `WalletExpired` or `AgentRevoked`. It is `NotAgent` when the signature is not from the wallet's current agent key, and can also name a router error such as `InvoiceAlreadyPaid`. Nothing moves when a wallet refuses.

## Refunds

`POST /v1/invoices/:id/refund`

A refund sends tUSD8 from your payout address back to the address that paid. It can only go to the original payer, and only up to what they paid.

| Field | Type | Meaning |
| --- | --- | --- |
| `amount` | string | Decimal tUSD8 amount to refund. Leave it out to refund everything that is left. |

```bash
curl -X POST http://localhost:3000/v1/invoices/inv_c84ace72c2ec3c695f6bda72/refund \
  -H "Authorization: Bearer $DUALPAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"amount": "5.00"}'
```

Returns `202` with a refund object. The transaction has been submitted but is not confirmed yet:

```json
{
  "id": "rf_2b7e1c9a4d5f60718293a4b5",
  "object": "refund",
  "invoice": "inv_c84ace72c2ec3c695f6bda72",
  "amount": "5.00",
  "status": "submitted",
  "tx_hash": "0x9f1c...",
  "explorer_url": "https://explorer-test.qday.info/tx/0x9f1c...",
  "created_at": "2026-12-07T11:00:00.000Z"
}
```

Once the chain confirms it, the invoice becomes `partially_refunded` or `refunded`, `refunded_amount` grows, and `invoice.refunded` is sent.

### Enabling refunds

DualPay never holds your funds, so it cannot refund for you until you allow it. In the dashboard open **Account > Refunds**, choose a refund limit and click **Enable refunds**. Your payout wallet signs two messages and pays no gas:

- an EIP-2612 `permit` that lets the router move up to the limit of your tUSD8, and
- a `RefundOperator` authorisation that lets DualPay's relayer call `refund` for your address (`DualPayRouter.setRefundOperatorWithSig`).

DualPay's relayer submits both. Refunds still only go to the original payer and only up to what they paid.

Each refund uses up part of the limit. When what is left is smaller than a refund, the API returns `409 refund_not_authorized` until you raise it, so set the limit to cover the refunds you expect. Until refunds are enabled the API returns `409 refund_not_authorized` too.

## Withdrawing

DualPay never holds your money: every payment lands in your payout wallet in the same transaction. To move tUSD8 out of it, open **Account > Withdraw** in the dashboard, enter the address to send to and an amount, and sign once. Your wallet signs an EIP-3009 transfer from your payout wallet to that address; DualPay's relayer submits it and pays the gas. The signature fixes the recipient and amount, so nobody can change them after you sign. Up to 20 withdrawals per 24 hours. Tokens sent to a wrong address cannot be recovered.

You can also export the wallet's key from **Account** and use it in any wallet, or link a wallet you already use and get paid into it directly.

## Webhooks

DualPay posts a signed JSON event to your endpoints when an invoice changes. There are two ways to add one:

- **In the dashboard.** Set an endpoint URL under **Developers**. It is signed with the account's signing secret, which starts with `whsec_`.
- **Through the API.** Apps add their own endpoints with [`/v1/webhook_endpoints`](#webhook-endpoints), each with its own secret. The Shopify app and the WooCommerce plugin do this when you connect them.

Every endpoint receives every event.

### Events

| Type | Sent when |
| --- | --- |
| `invoice.paid` | A payment is confirmed. |
| `invoice.expired` | The invoice expired unpaid. |
| `invoice.refunded` | A refund is confirmed. `data.invoice.refund` holds its `amount`, `tx_hash` and `explorer_url`. |
| `ping` | You clicked **Send test event** in the dashboard. `data` holds a `message` and no invoice. |

```json
{
  "id": "evt_5d0c7a3e9b1f42a68c0d7e21",
  "type": "invoice.paid",
  "created": 1796637852,
  "data": { "invoice": { "id": "inv_c84ace72c2ec3c695f6bda72", "object": "invoice", "status": "paid" } }
}
```

`data.invoice` is the full [invoice object](#the-invoice-object). The event ID is also sent in the `DualPay-Event-Id` header. A retried delivery carries the same ID, so use it to ignore an event you have already handled.

### Verify the signature

Every request carries a `DualPay-Signature` header:

```text
DualPay-Signature: t=1796637852,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd
```

`v1` is the hex HMAC-SHA256 of `<t>.<raw body>`, keyed with your signing secret. To verify:

1. Read the raw request body, before any JSON parsing.
2. Compute the HMAC over `t`, a dot, and the raw body.
3. Compare it with `v1` in constant time.
4. Reject the request if `t` is more than 5 minutes from now.

With the SDK:

```ts
import { verifyWebhook } from "@dualpay/sdk";

const event = verifyWebhook(rawBody, request.headers.get("dualpay-signature"), process.env.WEBHOOK_SECRET);
if (event.type === "invoice.paid") fulfil(event.data.invoice.metadata.order);
```

Without it, in Node:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(header, rawBody, secret) {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex"));
  const actual = Buffer.from(parts.v1);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
```

In PHP:

```php
<?php
function dualpay_verify(string $header, string $raw_body, string $secret): bool {
    parse_str(str_replace(',', '&', $header), $parts);
    if (empty($parts['t']) || empty($parts['v1'])) return false;
    if (abs(time() - (int) $parts['t']) > 300) return false;
    $expected = hash_hmac('sha256', $parts['t'] . '.' . $raw_body, $secret);
    return hash_equals($expected, $parts['v1']);
}
```

A complete receiver is in `examples/webhook-receiver.mjs`:

```bash
WEBHOOK_SECRET=whsec_... node examples/webhook-receiver.mjs 4010
```

### Webhook endpoints

An account can have up to 10 endpoints added through the API, besides the one set in the dashboard. They are listed under **Developers**, where you can delete them.

`POST /v1/webhook_endpoints`

| Field | Type | Meaning |
| --- | --- | --- |
| `url` | string, required | An `http` or `https` URL without a username or password, at most 2000 characters. |

Returns `201` with the endpoint. This is the only response that includes its `secret`, so store it:

```json
{
  "id": "we_224a537587f686ac8c798820",
  "object": "webhook_endpoint",
  "url": "https://shop.example/webhooks/dualpay",
  "secret": "whsec_...",
  "created_at": "2026-12-07T08:46:07.760Z"
}
```

An eleventh endpoint gets `409 too_many_webhook_endpoints`.

`GET /v1/webhook_endpoints` returns a list object with the endpoints, without their secrets.

`DELETE /v1/webhook_endpoints/:id` stops deliveries to it at once and marks its queued deliveries `failed`. It returns `{"id": "we_...", "object": "webhook_endpoint", "deleted": true}`, or `404 not_found`.

### Delivery and retries

- Reply with any `2xx` status within 10 seconds. Anything else counts as a failure, including a redirect.
- A failed delivery is retried after 10 seconds, 30 seconds, 2 minutes, 10 minutes and 1 hour. After the sixth failed attempt it is marked `failed`.
- The dashboard lists the last 50 deliveries with the response status, and can retry any that has not been delivered.
- A `ping` that fails is not retried.
- Each endpoint gets its own delivery of an event, with the same event ID, and retries on its own schedule.
- Rotating the dashboard signing secret takes effect at once. Deliveries still waiting are signed with the new secret. Endpoints added through the API keep their own secrets.

## SDK

`@dualpay/sdk` is the TypeScript client. It is a workspace package in the repository under `packages/sdk`. It is not published to npm. Build it with `pnpm --filter @dualpay/sdk build` and depend on it from a workspace package as `"@dualpay/sdk": "workspace:*"`.

### Merchant client

```ts
import { DualPay, DualPayError } from "@dualpay/sdk";

const dualpay = new DualPay({ apiKey: process.env.DUALPAY_API_KEY, baseUrl: "http://localhost:3000" });

const invoice = await dualpay.createInvoice(
  { amount: "12.50", description: "Order 42" },
  { idempotencyKey: "order-42" },
);
const same = await dualpay.getInvoice(invoice.id);
const paid = await dualpay.listInvoices({ status: "paid", limit: 50 });
const refund = await dualpay.refundInvoice(invoice.id, { amount: "5.00" });
```

A non-2xx reply throws `DualPayError` with `status`, `code` and `details`.

### Paying as an agent

```ts
import { payInvoice, getPaymentRequirements, getSpendingStatus } from "@dualpay/sdk";
import { privateKeyToAccount } from "viem/accounts";

const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);

// Pay from the agent key's own tUSD8 balance:
const { receipt, settlement, paidNow } = await payInvoice(invoice.pay_url, { account });

// Or pay from an AgentWallet, so its on-chain limits apply:
await payInvoice(invoice.pay_url, { account, agentWallet: "0x...", maxAmount: 20_000_000n });
```

| Function | What it does |
| --- | --- |
| `payInvoice(payUrl, options)` | Runs the whole 402 flow and returns the receipt. `paidNow` is false if the invoice was already paid. |
| `getPaymentRequirements(payUrl)` | Fetches the pay URL without paying. Returns the receipt if paid, otherwise the requirements. |
| `getSpendingStatus(wallet, options)` | Reads an agent wallet's limits and spend from the chain. |
| `verifyWebhook(rawBody, signature, secret)` | Verifies a webhook and returns the event. Throws if it does not verify. |

`maxAmount` is a check the SDK makes before signing, in base units (the MCP tool's `max_amount` is a decimal string such as `"20"`). A failed payment throws `DualPayError` whose `code` is the error code from the reply, and `details.policy_error` names the limit an agent wallet enforced. The SDK itself throws `amount_exceeds_max`, `unsupported_scheme` and `invalid_requirements` before signing.

## AI agents

An agent can pay a DualPay invoice in three ways: with the SDK's `payInvoice`, through the MCP server, or by speaking the [x402 flow](#agent-checkout-over-x402) itself. The [AI agents guide](/guides/ai-agents) walks through each.

### MCP server

`@dualpay/mcp` is a workspace package under `packages/mcp`. It is a local server that talks over stdio. Build it, then register the built file with your agent:

```bash
pnpm --filter @dualpay/sdk build
pnpm --filter @dualpay/mcp build
```

```json
{
  "mcpServers": {
    "dualpay": {
      "command": "node",
      "args": ["/path/to/DualPay/packages/mcp/dist/index.js"],
      "env": {
        "DUALPAY_BASE_URL": "http://localhost:3000",
        "AGENT_PRIVATE_KEY": "0x...",
        "AGENT_WALLET_ADDRESS": "0x..."
      }
    }
  }
}
```

| Variable | Meaning |
| --- | --- |
| `DUALPAY_BASE_URL` | Address of the DualPay server. Required. |
| `DUALPAY_API_KEY` | A merchant API key. Enables `create_invoice` and full `get_invoice`. |
| `AGENT_PRIVATE_KEY` | The agent's key. Enables `pay_invoice`. |
| `AGENT_WALLET_ADDRESS` | An `AgentWallet` to pay from. Its on-chain limits then apply. Without it, `pay_invoice` spends the agent key's own tUSD8. |
| `AEVUM_RPC_URL` | Optional RPC address for reading the wallet. |

| Tool | What it does |
| --- | --- |
| `create_invoice` | Creates an invoice. Takes `amount`, and optionally `description`, `expires_in`, `metadata` and `idempotency_key`. |
| `get_invoice` | Looks up an invoice by ID or pay URL. With a merchant key and an ID it returns the full invoice; otherwise what a payer sees. |
| `pay_invoice` | Pays an invoice over x402 and returns the receipt. Takes `invoice` and an optional `max_amount`, a decimal tUSD8 string. |
| `get_spending_status` | Reads the agent wallet's balance, limits, spend in the last 24 hours, expiry and allowlist. |

### Agent wallets

An `AgentWallet` is a contract its owner funds for an agent. The agent key can only pay DualPay invoices, within a cap per payment, a limit per rolling 24 hours, a merchant allowlist and an expiry. The owner can change the limits, withdraw, replace the agent key and revoke it. See the [agent spending limits guide](/guides/agent-wallets).

## Testing

- DualPay runs on the QDay Aevum testnet: chain ID `44005`, RPC `https://rpc-test.qday.info`, explorer `https://explorer-test.qday.info`.
- Gas is paid in tQDAY. Get it from the faucet at `https://faucet.qday.info/en`. A payer who uses the one-signature option needs tUSD8 only.
- Create a merchant and an API key without signing in (for API testing; it has no dashboard sign-in):

```bash
pnpm --filter @dualpay/web seed "Demo Store" 0xYourPayoutAddress
```

- Pay an invoice from a script. Build the SDK first with `pnpm --filter @dualpay/sdk build`:

```bash
AGENT_PRIVATE_KEY=0x... pnpm --filter @dualpay/examples agent-pay <pay_url>
```

- Use a short `expires_in`, such as 60, to see `invoice.expired`.
- Use **Send test event** in the dashboard to check that your webhook endpoint verifies signatures.

## Limits

| Limit | Value |
| --- | --- |
| Amount precision | 6 decimal places |
| `expires_in` | 60 seconds to 7 days, default 30 minutes |
| `description` | 500 characters |
| `metadata` | 20 keys, 40 characters per key, 500 per value |
| `return_url` | 2000 characters |
| `Idempotency-Key` | 255 characters |
| `limit` when listing | 100 |
| Webhook endpoints per account | 1 set in the dashboard, plus 10 added through the API |
| Webhook response time | 10 seconds |
| Webhook timestamp tolerance | 5 minutes |
| Old key after rotation | works for 24 hours, or stops at once with **Rotate now** |

The API has no rate limiting yet.
