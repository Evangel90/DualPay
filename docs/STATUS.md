# Verification status

Last updated: 2026-12-10.

"Fork" means a local Anvil fork of the Aevum testnet: real chain state and the real tUSD8
contract, with DualPay's contracts deployed to the fork. It is not a testnet deployment.

## Not done yet

- **Contracts are not deployed to the Aevum testnet.** Deployment needs a funded deployer key.
  Everything below marked "fork" still has to be repeated against the real deployment.
- **Explorer verification** of the contracts (Blockscout) has not been attempted.
- **Shopify** has not been installed on a development store (needs partner credentials): OAuth, Admin GraphQL and the checkout extension are untested in Shopify itself.
- **Google and GitHub sign-in** have not been tried against the real providers (needs OAuth client IDs and secrets).
- **A real browser wallet and a hardware or platform passkey** have not been used. The browser flows below were
  clicked through with Chrome's virtual authenticator and a wallet that forwards to the fork's accounts.

## Verified

| Area | Check | How |
| --- | --- | --- |
| tUSD8 | EIP-3009 and EIP-2612 present; EIP-712 domain `tUSD8` / `2` | Selectors in the implementation bytecode; computed domain separator equals the on-chain one |
| Chain | Supports PUSH0, not Cancun opcodes; `eth_getLogs` limited to 1000 blocks | Direct RPC calls to the testnet |
| Router | pay, payWithAuthorization, refund, expiry, replay, altered amount/merchant/expiry, forged voucher | 30 Foundry tests incl. fuzzing |
| Router | pay, payWithAuthorization and refund against the real tUSD8 | Foundry fork tests |
| AgentWallet | cap, daily limit and roll-off, allowlist, expiry, revoke, relayed intent, owner-only controls | 17 Foundry tests incl. fuzzing |
| REST API | create, idempotent replay, key reuse conflict, validation, list, auth errors | curl against the dev server |
| Indexer + webhooks | paid, refunded (partial and full), expired; HMAC verified by the receiver | Fork |
| Refund API | rejected until the merchant authorises it; partial and full refunds; over-refund rejected | Fork |
| Relayed checkout payment | correct signature settles; underpayment and replay rejected | Fork |
| Agent 402 flow | 402 with requirements, signed retry, 200 with receipt | Fork, `examples/agent-pay.ts` |
| Agent limits via 402 | over cap, over daily limit and non-allowlisted merchant all blocked on-chain | Fork |
| MCP server | lists 4 tools; `get_spending_status` and `create_invoice` return real data | stdio JSON-RPC session |
| Docker | image builds, migrates on boot, serves the app | `docker compose up` against the fork |
| WooCommerce | order via the Store API (block checkout backend), paid, completed by webhook with tx hash; admin refund; expiry cancels; forged webhook rejected | WordPress 7.1 + WooCommerce 11.3 in Docker, fork |
| WooCommerce | block checkout page loads the plugin's payment method script and data | Page source |
| Site | landing page, `/docs` (rendered from `docs/API.md`), `/guides` and five guides, 404 page | `next build`, HTTP 200s, headless Chrome screenshots |
| Dashboard | overview totals, payment link form with QR, payments table, developers page, account page | Session cookie against a local chain; totals matched an invoice paid by `examples/agent-pay.ts` |
| Webhooks | "Send test event" delivers a signed `ping`; a failed ping is not retried | Local receiver, HMAC recomputed independently |
| Shopify app | Connect with an API key (webhook endpoint registered automatically), invoice per order, mark as paid, refunds from Shopify, signed DualPay webhooks | 73 unit tests; client, connect, orders, refunds and webhook code run against the local DualPay, including a real signed `invoice.expired` |
| WooCommerce plugin | Connect with an API key, invoice per order, block and classic checkout, mark as paid, refunds from WooCommerce, signed DualPay webhooks | 41 unit tests in a PHP container; full WordPress stack in Docker against the local DualPay: real `invoice.paid`, a 202 refund confirmed by `invoice.refunded`, and `refund_not_authorized` |
| Webhook endpoints API | Apps add up to 10 endpoints, each with its own secret; every event goes to each | Local receiver verified an `invoice.expired` signed with the endpoint's secret |
| Browser flows | Signup and login with a passkey; paying on the checkout page with one signature (relayed) and with approve + pay; refund from the dashboard with the payout wallet; enabling API refunds then refunding via the relayer; creating an agent wallet and depositing into it | Headless Chrome (Playwright) with a virtual WebAuthn authenticator and an EIP-1193 provider over the fork's accounts; each result checked on-chain or through the API, fork |

## Deviations from the brief

- **x402:** no QDay facilitator endpoint is published, so DualPay settles through its own router
  with DualPay-specific schemes inside the x402 v2 envelope. Stock x402 `exact` clients are not
  supported.
- **Agent wallets:** QDay's session-scoped wallets are not published; `AgentWallet` is used.
- **Gasless via paymaster (stretch):** not built; the paymaster is not published.
- **Refunds:** `refund` also takes an amount, for partial refunds from WooCommerce.
