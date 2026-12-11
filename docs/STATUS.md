# Verification status

Last updated: 2026-12-11.

"Fork" means a local Anvil fork of the Aevum testnet: real chain state and the real tUSD8
contract, with DualPay's contracts deployed to the fork. It is not a testnet deployment.

## Not done yet

- **The plugins** have not been run against the testnet deployment (their test suites pass on their own).
- **Shopify** has not been installed on a development store (needs partner credentials): OAuth, Admin GraphQL and the checkout extension are untested in Shopify itself.
- **Google sign-in** has only been checked up to the redirect to Google; finishing it needs a real Google account in a
  browser. Linking an existing wallet and exporting the wallet key have not been tried.
- **A real browser wallet** has not been used on the checkout page. The checkout flows below were clicked through with
  a wallet that forwards to the fork's accounts.

## Verified

| Area | Check | How |
| --- | --- | --- |
| tUSD8 | EIP-3009 and EIP-2612 present; EIP-712 domain `tUSD8` / `2` | Selectors in the implementation bytecode; computed domain separator equals the on-chain one |
| Chain | Supports PUSH0, not Cancun opcodes; `eth_getLogs` limited to 1000 blocks | Direct RPC calls to the testnet |
| Router | pay, payWithAuthorization, refund, expiry, replay, altered amount/merchant/expiry, forged voucher | 30 Foundry tests incl. fuzzing |
| Testnet deployment | DualPayRouter `0x923bc868c4F0b365dc9621F2FD7f232fe17106e2` and AgentWalletFactory `0xfDA9458b5019BC80B43399fD36FCf318ec86c751` deployed (block 5368679); token, voucher signer, owner and factory router read back on-chain; both verified on Blockscout; the app indexes the router; an invoice was created and its pay URL returned 402 | Aevum testnet |
| Router | refund operator set by the merchant's signature: relayed by anyone, revocable, replay and expiry rejected, wrong signer or altered fields rejected, then used for a refund | 6 Foundry tests |
| Router | pay, payWithAuthorization and refund against the real tUSD8; gasless refund setup (tUSD8 `permit` + signed refund operator) then a relayed refund, with the merchant holding no gas | Foundry fork tests |
| Privy sign-in, testnet | Passkey sign-up creates a Privy user and wallet, the merchant names the store and gets an API key, the dashboard loads; Enable refunds signs both messages with the Privy wallet and the relayer submits them (refund operator set and 100 tUSD8 allowance read back on-chain, merchant wallet has no gas); sign out and sign back in with the passkey; "Continue with Google" redirects to Google | Headless Chrome with a virtual authenticator against the live Privy app, Aevum testnet |
| Agents and webhooks, testnet | An agent key pays over x402 (402 with requirements, signed retry, 200 with receipt); an owner creates and funds an AgentWallet (0.10 per payment, 0.15 a day, one merchant); the agent key, holding no gas, pays 0.08 from it; 0.12 is refused as OverPerPaymentCap and a second 0.08 as OverDailyLimit; the merchant's receiver gets a correctly signed `invoice.paid` for both payments | `scripts/check-agents.mts` against the Aevum testnet |
| Withdrawals, testnet | A merchant wallet with no gas is paid 0.30 tUSD8, sees the balance, withdraws in two signed parts that the relayer submits; replayed and redirected signatures, more than the balance and sending to itself are refused; history lists both; the payer gets everything back | `scripts/check-withdrawals.mts` against the Aevum testnet |
| Gasless refunds, testnet | Relayed one-signature payment of 0.40 tUSD8, then the gasless refund checks below at that scale (16 checks); the payout wallet never held gas and the payer got everything back | `AMOUNT=0.40 tsx scripts/check-gasless-refunds.mts`, Aevum testnet |
| Gasless refunds | Refund refused before setup; enabled with two signatures from a wallet with no gas, relayed by DualPay; replayed signatures rejected; partial refund through the API; refund over the limit refused; limit raised with one signature; full refund; the payout wallet never held gas | `apps/web/scripts/check-gasless-refunds.mts` against the app, fork |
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
| Browser flows | Paying on the checkout page with one signature (relayed) and with approve + pay; creating an agent wallet and depositing into it | Headless Chrome (Playwright) with an EIP-1193 provider over the fork's accounts; each result checked on-chain or through the API, fork |
| Dashboard | Account page shows the payout wallet and refund status; invoice page shows a refunded invoice; `/login` and `/signup` explain when Privy is not configured | Headless Chrome with a session cookie, no page errors, fork |

## Deviations from the brief

- **x402:** no QDay facilitator endpoint is published, so DualPay settles through its own router
  with DualPay-specific schemes inside the x402 v2 envelope. Stock x402 `exact` clients are not
  supported.
- **Agent wallets:** QDay's session-scoped wallets are not published; `AgentWallet` is used.
- **Gasless via paymaster (stretch):** not built; the paymaster is not published.
- **Refunds:** `refund` also takes an amount, for partial refunds from WooCommerce.
