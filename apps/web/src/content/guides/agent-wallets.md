An agent wallet is a contract you fund for an AI agent. The agent's key can do one thing with it: pay DualPay invoices, within the limits you set. The contract checks the limits itself, so neither the agent nor DualPay's server can go around them.

| Limit | What it does |
| --- | --- |
| **Per-payment cap** | The most a single payment can be. |
| **Daily limit** | The most the wallet can pay in a rolling 24 hours. |
| **Allowed merchants** | The payout addresses the wallet may pay. With none, it cannot pay anyone. |
| **Expiry** | The date the agent's access ends. |

The agent key cannot transfer tokens, approve spenders or change the limits. Only you, the owner, can withdraw.

## Before you start

- **A DualPay account**, to open the dashboard.
- **An owner wallet** on the QDay Aevum testnet with some tQDAY for gas and the tUSD8 you want to give the agent. This wallet owns the agent wallet.
- **An agent key.** You can generate one while creating the wallet.
- **A server with agent wallets switched on.** If you run DualPay yourself, set `AGENT_WALLET_FACTORY_ADDRESS`; without it the page says agent wallets are not configured.

## Create a wallet

1. Open [Agent wallet](/dashboard/agent) in the dashboard.
2. Connect the owner wallet and switch it to Aevum.
3. Under **Create an agent wallet**, enter the agent's address. Or click **Generate a key**: the dashboard creates a key, fills in its address and shows the private key once. Copy it and give it to your agent.
4. Set the **per-payment cap**, the **daily limit** and how many days until it **expires**. The form starts at 5 tUSD8 per payment, 20 per day and 30 days.
5. Leave your own payout address on the allowlist if the agent should be able to pay you.
6. Create the wallet and confirm the transaction.

The wallet now appears on the page with its address. Give that address to your agent as `AGENT_WALLET_ADDRESS`. See the [AI agents guide](/guides/ai-agents).

## Fund it

Deposit tUSD8 into the wallet from the **Funds** section. The agent can only spend what the wallet holds, so the balance is a hard ceiling on top of the limits. You can withdraw what is left at any time.

## Change the limits

Everything on the wallet's card is a transaction from the owner wallet.

| Action | What it does |
| --- | --- |
| **Limits** | Sets a new cap, daily limit and, if you enter days, a new expiry. |
| **Allow a merchant** | Adds a payout address to the allowlist, or removes one. |
| **Funds** | Deposits tUSD8 or withdraws it to the owner wallet. |
| **Replace agent key** | Installs a new agent key. This also lifts a revoke. |
| **Revoke agent** | Stops the agent paying at once. The funds stay in the wallet. |

The card also shows the wallet's balance, how much it has spent, and each payment it made with a link to the transaction.

## What a refusal looks like

When a payment breaks a limit, the contract reverts and nothing moves. The agent gets `402` with the name of the limit:

```json
{
  "error_code": "spending_policy_violation",
  "policy_error": "OverPerPaymentCap",
  "policy_args": ["8000000", "5000000"]
}
```

| `policy_error` | Meaning |
| --- | --- |
| `OverPerPaymentCap` | The invoice is larger than the cap. The arguments are the amount and the cap. |
| `OverDailyLimit` | The payment would pass the daily limit. The arguments are the amount and what is left. |
| `MerchantNotAllowed` | The invoice's merchant is not on the allowlist. |
| `WalletExpired` | The expiry date has passed. |
| `AgentRevoked` | You revoked the agent. |
| `NotAgent` | The payment was not signed by the wallet's current agent key, for example after you replaced it. |

Amounts in `policy_args` are in base units, with 6 decimals: `8000000` is 8.00 tUSD8.

## Check the limits from code

The agent can read its own limits before it pays.

```ts
import { getSpendingStatus } from "@dual-pay/sdk";

const status = await getSpendingStatus("0x...AgentWallet", { merchant: "0x...payout address" });
// { per_payment_cap: "5.00", daily_limit: "20.00", remaining_daily: "17.00", merchant_allowed: true, ... }
```

With the MCP server, the `get_spending_status` tool returns the same.

## Questions

### How exactly is the daily limit counted?

Spend is tracked in one-hour buckets, and the limit covers the current hour and the 23 before it. So the window is between 23 and 24 hours long.

### What happens if the agent key leaks?

Whoever holds it can pay DualPay invoices to merchants on your allowlist, within the cap and the daily limit, until the wallet expires. They cannot withdraw. Click **Revoke agent** to stop it, then **Replace agent key** with a new key.

### Can the agent pay without an agent wallet?

Yes, from the agent key's own tUSD8 balance. Then no on-chain limits apply and the agent can spend everything the key holds.
