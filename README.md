# DualPay

**One invoice, payable by a person in a browser or by an AI agent over HTTP.**
Non-custodial checkout that settles in tUSD8 on the QDay Aevum testnet.

Live: **https://dualpay.up.railway.app** (Aevum testnet, chain 44005).
Demo video: [`demo/DualPay-demo.mp4`](demo/DualPay-demo.mp4). Live demo script: [`docs/DEMO.md`](docs/DEMO.md).

Built for the Aevum Builder Challenge #1. MIT licensed.

## The problem

Merchants are about to have two kinds of customer: people, who pay through a checkout page, and
software agents, which pay through an API. Today those are separate integrations, and letting an
agent hold a spending key means trusting it not to overspend.

DualPay gives a merchant one invoice object with two doors:

- a **hosted checkout page** for people (connect a wallet, pay with one signature);
- a **pay URL** for agents that answers `402 Payment Required` with [x402](https://www.x402.org)
  payment requirements and settles when the agent retries with a signed payment.

Both doors settle through the same contract, so the merchant sees one status, one webhook and one
refund path. Agents can pay from an **AgentWallet** contract whose owner sets a per-payment cap, a
daily limit and a merchant allowlist that the chain enforces.

## Architecture

```mermaid
flowchart LR
  subgraph Merchant
    WC[WooCommerce plugin]
    SH[Shopify app]
    API[Own backend / SDK]
  end
  subgraph DualPay server
    REST[REST API + dashboard]
    PAY[Hosted checkout /pay/:id]
    X402[Agent endpoint /v1/invoices/:id/pay]
    REL[Relayer]
    IDX[Indexer]
    HOOK[Webhook sender]
    DB[(Postgres)]
  end
  subgraph QDay Aevum testnet
    ROUTER[DualPayRouter]
    AW[AgentWallet]
    TOKEN[tUSD8]
  end
  Human((Person + wallet))
  Agent((AI agent))

  WC & SH & API -->|create invoice| REST
  REST --> DB
  Human --> PAY
  Agent -->|GET -> 402 -> signed retry| X402
  PAY & X402 -->|signed authorization| REL
  REL -->|payWithAuthorization| ROUTER
  REL -->|payWithSignature| AW --> ROUTER
  Human -->|approve + pay| ROUTER
  ROUTER -->|transfer payer -> merchant| TOKEN
  ROUTER -. InvoicePaid / InvoiceRefunded .-> IDX --> DB
  IDX --> HOOK -->|signed webhooks| WC & SH & API
```

| Path | What it is |
| --- | --- |
| `contracts/` | Foundry project: `DualPayRouter`, `AgentWallet`, `AgentWalletFactory` |
| `apps/web/` | Next.js app: marketing site, `/docs` and `/guides`, REST API, hosted checkout, merchant dashboard, indexer, webhooks |
| `docs/API.md` | The API reference; `/docs` renders this file |
| `packages/sdk/` | TypeScript client for the merchant API and the agent 402 flow |
| `packages/mcp/` | MCP server exposing `create_invoice`, `get_invoice`, `pay_invoice`, `get_spending_status` |
| `plugins/woocommerce/` | WooCommerce payment gateway (PHP) with a Docker test stack |
| `apps/shopify/` | Shopify app (manual payment method, webhooks, refunds, Complete payment extension); its own pnpm workspace |
| `examples/` | Agent payment script and a webhook receiver |

## Contracts

Chain: QDay Aevum testnet, chain ID `44005`, RPC `https://rpc-test.qday.info`,
explorer `https://explorer-test.qday.info`.

| Contract | Address |
| --- | --- |
| tUSD8 (QDay's token, 6 decimals) | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| DualPayRouter | [`0x923bc868c4F0b365dc9621F2FD7f232fe17106e2`](https://explorer-test.qday.info/address/0x923bc868c4F0b365dc9621F2FD7f232fe17106e2) (verified; deployed at block 5368679) |
| AgentWalletFactory | [`0xfDA9458b5019BC80B43399fD36FCf318ec86c751`](https://explorer-test.qday.info/address/0xfDA9458b5019BC80B43399fD36FCf318ec86c751) (verified) |

**DualPayRouter** settles invoices. Invoices are created off-chain; the server signs an EIP-712
voucher over `(id, merchant, amount, expiry)` and the router only settles an invoice that carries a
valid voucher, so an invoice cannot be forged and its amount, merchant or expiry cannot be changed.

- `pay(invoice, voucher)` pulls exactly `amount` from the caller and sends it to the merchant.
- `payWithAuthorization(...)` does the same from one EIP-3009 signature, submitted by any relayer.
  The signature's nonce must be the invoice digest, so it cannot be spent on a different invoice.
- `refund(invoiceId[, amount])` sends tUSD8 from the merchant back to the original payer. The
  merchant calls it, or an operator the merchant has authorised with `setRefundOperator`, or with
  `setRefundOperatorWithSig`: the merchant's EIP-712 signature, submitted by anyone, so the
  merchant needs no gas.
- Rejects expired, already-paid and altered invoices. Emits `InvoicePaid` and `InvoiceRefunded`.
- The router never keeps a balance: funds move payer to merchant inside one transaction.

**AgentWallet** holds an agent's budget. The agent key can only pay DualPay invoices, within:
a per-payment cap, a rolling 24-hour limit, a merchant allowlist and an expiry. The owner can
change limits, withdraw, replace the agent key and revoke it. The agent either calls `pay` itself
or signs a `PayIntent` that a relayer submits, so the agent needs no gas.

```sh
cd contracts
forge test                                           # 49 tests, incl. fuzzing
forge test --match-contract Fork --fork-url aevum    # against the real tUSD8
```

## Core flows

**A person pays.** The merchant creates an invoice and sends the customer to `checkout_url`. The
page shows the merchant, amount and a countdown. The customer connects a wallet (the page offers to
add or switch to Aevum), then either signs one EIP-3009 authorization that DualPay relays (no gas
needed), or sends approve + pay from their own wallet. The page shows pending, success or failure,
then a receipt with an explorer link, and redirects to the merchant's `return_url`. A QR code and
wallet deep links hand the page to a mobile wallet.

**An agent pays.**

```
GET /v1/invoices/inv_123/pay
-> 402 Payment Required
   PAYMENT-REQUIRED: base64({ x402Version: 2, resource, accepts: [ ... ] })

GET /v1/invoices/inv_123/pay
PAYMENT-SIGNATURE: base64({ x402Version: 2, accepted, payload: { signature, ... } })
-> 200 OK  { object: "receipt", tx_hash, explorer_url, ... }
   PAYMENT-RESPONSE: base64({ success: true, transaction, network: "eip155:44005", payer })
```

`accepts` offers three schemes: `dualpay-authorization` (EIP-3009 signature from the agent's own
balance), `dualpay-agent-wallet` (a `PayIntent` signature for an AgentWallet) and `dualpay-onchain`
(the agent paid on-chain itself and presents the transaction hash).

**Refund.** `POST /v1/invoices/:id/refund` (or the dashboard, or the WooCommerce or Shopify admin).
The refund goes from the merchant's payout address to the original payer through the router, sent
by the DualPay relayer. The merchant enables refunds once with two signatures and no gas: an
EIP-2612 permit approving the router for a refund limit, and a `RefundOperator` authorisation for
the relayer. The relayer submits both.

**Withdraw.** Payments already sit in the merchant's payout wallet; DualPay holds nothing. To move
tUSD8 elsewhere (an exchange, another wallet), the merchant enters an address and amount under
Account > Withdraw and signs an EIP-3009 `TransferWithAuthorization` with the payout wallet. The
relayer submits it, so the merchant needs no gas. The signature fixes sender, recipient and amount.
At most 20 relayed withdrawals per merchant per 24 hours, since the relayer pays their gas.

**Limit breach.** An agent paying from an AgentWallet asks for more than its cap, exceeds its daily
limit, or tries a merchant that is not on the allowlist. The wallet contract reverts, nothing
moves, and the agent gets `402` with `error_code: spending_policy_violation` and the name of the
on-chain error (`OverPerPaymentCap`, `OverDailyLimit`, `MerchantNotAllowed`, ...).

## Run it locally

Requirements: Docker. For development also Node 22+, pnpm 9 and Foundry.

```sh
cp .env.example .env      # then fill it in, see below
docker compose up --build
# open http://localhost:3000   (WEB_PORT=3210 docker compose up  to use another port)
```

What `.env` needs:

| Variable | What |
| --- | --- |
| `ROUTER_ADDRESS`, `AGENT_WALLET_FACTORY_ADDRESS` | deployed contract addresses |
| `VOUCHER_SIGNER_PRIVATE_KEY` | signs invoice vouchers; holds no funds (`cast wallet new`) |
| `RELAYER_PRIVATE_KEY` | pays gas for relayed payments and refunds; needs a little tQDAY |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `APP_URL` | public URL of the app |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Privy app for merchant sign-in and wallets (dashboard.privy.io). Enable Google and passkey login and add `APP_URL` as an allowed origin |

To deploy your own contracts:

```sh
cd contracts && forge install
set -a; . ../.env; set +a        # DEPLOYER_PRIVATE_KEY and VOUCHER_SIGNER_ADDRESS
forge script script/Deploy.s.sol --rpc-url aevum --broadcast --legacy
```

Development without Docker: `docker compose up -d db`, `pnpm install`,
`pnpm --filter @dualpay/web db:migrate`, `pnpm dev`.

Create a merchant by signing up at `/signup` (Google or a passkey, through Privy), or,
for API-only testing, from the command line (such a merchant has no dashboard sign-in):

```sh
pnpm --filter @dualpay/web seed "Demo Store" 0xYourPayoutAddress [webhookUrl]
```

### Test tokens

- **tQDAY** (gas): https://faucet.qday.info/en
- **tUSD8**: check the same faucet page; QDay's docs do not describe a separate tUSD8 faucet. A
  payer who uses the one-signature flow needs tUSD8 only, no tQDAY.

## API

All `/v1` merchant routes take `Authorization: Bearer <api key>`. Amounts are decimal strings.

```sh
curl -X POST $APP_URL/v1/invoices \
  -H "Authorization: Bearer $DUALPAY_API_KEY" -H "Idempotency-Key: order-42" \
  -d '{"amount":"12.50","description":"Order 42","return_url":"https://shop.example/thanks","metadata":{"order":"42"}}'
```

| Route | |
| --- | --- |
| `POST /v1/invoices` | create; `Idempotency-Key` makes retries safe |
| `GET /v1/invoices/:id` | fetch one |
| `GET /v1/invoices?limit=&starting_after=&status=` | list, newest first |
| `POST /v1/invoices/:id/refund` | refund all or `{"amount":"5.00"}` |
| `GET /v1/invoices/:id/pay` | agent checkout (no API key; 402 flow) |

Invoice statuses: `pending`, `paid`, `expired`, `partially_refunded`, `refunded`.

**Webhooks:** `invoice.paid`, `invoice.expired`, `invoice.refunded`, and `ping` (the dashboard's test button). Each request carries
`DualPay-Signature: t=<unix>,v1=<hex>` where `v1 = HMAC-SHA256(secret, "<t>.<raw body>")`. Failed
deliveries are retried after 10 s, 30 s, 2 min, 10 min and 1 h; the dashboard shows the delivery log
and can retry by hand. `verifyWebhook` in the SDK and `examples/webhook-receiver.mjs` show
verification.

**SDK** ([`@dual-pay/sdk`](https://www.npmjs.com/package/@dual-pay/sdk) on npm): `npm install @dual-pay/sdk viem`

```ts
import { DualPay, payInvoice } from "@dual-pay/sdk";

const dualpay = new DualPay({ apiKey, baseUrl });
const invoice = await dualpay.createInvoice({ amount: "12.50" }, { idempotencyKey: "order-42" });

// agent side
const { receipt } = await payInvoice(invoice.pay_url, { account, agentWallet });
```

**Agent example:** `AGENT_PRIVATE_KEY=0x... pnpm --filter @dualpay/examples agent-pay <pay_url>`

**MCP server** ([`@dual-pay/mcp`](https://www.npmjs.com/package/@dual-pay/mcp) on npm): register
`npx -y @dual-pay/mcp` with your agent, with `DUALPAY_BASE_URL`, and optionally `DUALPAY_API_KEY`
(merchant tools), `AGENT_PRIVATE_KEY` and `AGENT_WALLET_ADDRESS` (paying within on-chain limits).

## WooCommerce

`plugins/woocommerce/` holds the gateway plugin, a script that builds the installable zip
(`./build.sh`) and a Docker WordPress stack. See [`plugins/woocommerce/README.md`](plugins/woocommerce/README.md).

Checkout creates an invoice, puts the order on hold and redirects to the hosted checkout. The signed
`invoice.paid` webhook completes the order with the transaction hash as its transaction ID;
`invoice.expired` cancels it; refunds from the WooCommerce admin go through the refund API. Works
with the classic and the block-based checkout. **tUSD8 is charged 1:1 with USD**, so the gateway is
only offered when the store currency is USD.

## Shopify

`apps/shopify/` — see [`apps/shopify/README.md`](apps/shopify/README.md).

**This is not a native Shopify payment gateway.** Shopify only lets approved Payments Partners add
an off-site payment method to checkout. Instead the merchant adds a *manual payment method* named
"Pay with tUSD8 (DualPay)". The app receives `orders/create`, creates an invoice for orders that
used that method, shows a **Complete payment** button on the thank-you and order status pages
through a UI extension, and on a signed `invoice.paid` marks the order as paid through the Admin
GraphQL API. Connecting it registers its own webhook endpoint through `/v1/webhook_endpoints`.
Refunds recorded in Shopify go through the refund API. It is its own pnpm workspace: run
`pnpm install` in `apps/shopify`.

## Security model

- **Non-custodial.** Payments go payer to merchant in one transaction. The router and the server
  never hold funds. The relayer key only pays gas.
- **What the server is trusted for.** It signs vouchers, so a compromised voucher key could issue
  invoices naming an attacker as merchant. It cannot move anyone's funds: a payer still signs for
  a specific invoice (merchant, amount, expiry). The router owner can rotate the voucher signer.
- **Payer signatures are bound to one invoice.** The EIP-3009 nonce is the invoice digest, and the
  token only lets the router submit it (`receiveWithAuthorization`), so a relayer cannot redirect
  it or front-run it.
- **Agent limits are on-chain.** The AgentWallet checks cap, daily limit, allowlist, expiry and
  revoke before calling the router. The SDK and server cannot bypass them.
- **Refunds** only go to the original payer, only up to the amount paid, and come out of the
  merchant's own balance and allowance.
- **API keys** are stored as SHA-256 hashes. Rotation issues a new key and keeps the old one for
  24 hours, or revokes it at once.
- **Webhooks** in both directions are HMAC-verified over the raw body with a timestamp.
- **Merchant login** is Google or a passkey, through Privy. The server verifies
  Privy's access token and matches accounts on the Privy user ID, never on email, then issues its
  own session cookie. No passwords.
- **Payout wallets** must be one of the merchant's own wallets according to Privy: the wallet
  Privy creates at sign-up, or a wallet they linked. DualPay never sees the keys; the merchant can
  export the created wallet's key from the dashboard.
- **Confirmations.** The indexer acts on events `CONFIRMATIONS` blocks behind the head (default 2).
  Invoices expire on chain time, after every block in which they could be paid has been indexed.

## Known limitations

- **Not a stock x402 `exact` client target.** QDay publishes no facilitator endpoint for Aevum yet,
  so DualPay settles payments itself. It uses x402 v2 headers and objects, but its schemes are
  DualPay-specific because settlement goes through the router and the signature is tied to the
  invoice. A stock x402 client will not find a scheme it supports; use `@dual-pay/sdk` or the MCP
  server.
- **No ERC-4337 paymaster path.** An EntryPoint v0.7 and a bundler answer on Aevum, but QDay has
  not published the paymaster. The one-signature flow already lets a payer pay without gas.
- **QDay's session-scoped agent wallets are not used**; their contracts and SDK are not published.
  `AgentWallet` is DualPay's own policy contract.
- The "daily" limit uses 24 one-hour buckets, so the window is 23 to 24 hours.
- tUSD8 can blacklist addresses and pause; a blacklisted payer or merchant cannot settle.
- The relayer is one hot key with an in-process nonce manager: fine for a demo, not for scale.
- The Shopify app keeps shop tokens in a local JSON file and handles one DualPay merchant.
- Testnet only. Nothing here has been audited.

## Post-quantum note

QDay's roadmap moves accounts from ECDSA today to hybrid ECDSA + ML-DSA-65 signatures later, with
Aevum settling on Abelian. DualPay uses ordinary ECDSA accounts and EIP-712 signatures today and
**makes no claim of post-quantum security**. Because it relies on the chain's account and
signature model rather than its own cryptography, it would inherit the chain's hybrid signatures
once QDay ships them; the voucher and agent-intent checks in the contracts verify ECDSA directly
and would need an update to accept the new scheme.

## Status

See [`docs/STATUS.md`](docs/STATUS.md) for exactly what has been verified and how.
A live demo walkthrough is in [`docs/DEMO.md`](docs/DEMO.md).
