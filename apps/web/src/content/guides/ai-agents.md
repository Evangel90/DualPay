Every DualPay invoice has a **pay URL** next to its checkout page. An agent requests it, gets `402 Payment Required` with the amount, token and merchant, signs a payment, retries, and gets a receipt. The agent never sends a transaction or holds gas: DualPay's relayer submits the payment.

There are three ways to give an agent this ability. Pick one.

| Way | Use it when |
| --- | --- |
| **MCP server** | Your agent runs in a client that supports local MCP servers, such as Claude, Codex or Cursor. |
| **TypeScript SDK** | You are writing the agent's code yourself. |
| **Plain HTTP** | You use another language. The [API reference](/docs#agent-checkout-over-x402) describes the messages. |

## Before you start

- **Node.js.** The SDK and the MCP server are on npm as [`@dual-pay/sdk`](https://www.npmjs.com/package/@dual-pay/sdk) and [`@dual-pay/mcp`](https://www.npmjs.com/package/@dual-pay/mcp).
- **An agent key.** A private key the agent signs with. Create a new one for the agent. Do not reuse a key that holds your own funds.
- **tUSD8 for the agent.** Either in the agent key's own address, or better, in an [agent wallet](/guides/agent-wallets) with spending limits.

> Give the agent a wallet with limits rather than a funded key. With a funded key, the agent can spend the whole balance on any invoice.

## Use the MCP server

### 1. Register it with your agent

The server is published on npm as [`@dual-pay/mcp`](https://www.npmjs.com/package/@dual-pay/mcp). Add it to your client's MCP configuration; `npx` downloads and runs it locally, and it talks over stdio.

```json
{
  "mcpServers": {
    "dualpay": {
      "command": "npx",
      "args": ["-y", "@dual-pay/mcp"],
      "env": {
        "DUALPAY_BASE_URL": "https://dualpay.up.railway.app",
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
| `AGENT_PRIVATE_KEY` | The agent's key. Needed to pay. |
| `AGENT_WALLET_ADDRESS` | The agent wallet to pay from. Its on-chain limits then apply. Leave it out to spend the agent key's own tUSD8. |
| `DUALPAY_API_KEY` | A merchant API key. Only needed if the agent should also create invoices. |
| `AEVUM_RPC_URL` | Optional RPC address for reading the wallet's limits. |

### 2. Ask the agent to pay

The server gives the agent four tools.

| Tool | What it does |
| --- | --- |
| `get_invoice` | Looks up an invoice by ID or pay URL: the amount, the merchant and when it expires, or the receipt if it is paid. |
| `get_spending_status` | Reads the agent wallet's balance, cap, daily limit, spend in the last 24 hours, expiry and allowed merchants. |
| `pay_invoice` | Pays an invoice and returns the receipt. Takes an optional `max_amount`, a decimal tUSD8 string such as `"20"`. |
| `create_invoice` | Creates an invoice as a merchant. Needs `DUALPAY_API_KEY`. |

Give the agent a pay URL or an invoice ID and ask it to pay. If the payment breaks one of the wallet's limits, the tool returns `spending_policy_violation` with the name of the limit, and nothing moves.

## Use the SDK

Install it from npm: `npm install @dual-pay/sdk viem`.

```ts
import { DualPayError, getSpendingStatus, payInvoice } from "@dual-pay/sdk";
import { privateKeyToAccount } from "viem/accounts";

const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const agentWallet = process.env.AGENT_WALLET_ADDRESS; // optional

try {
  const { receipt } = await payInvoice(payUrl, { account, agentWallet, maxAmount: 20_000_000n });
  console.log(receipt.tx_hash);
} catch (err) {
  if (err instanceof DualPayError && err.code === "spending_policy_violation") {
    console.error("Blocked by the wallet:", err.details.policy_error);
  }
}
```

- With `agentWallet`, the agent key signs an intent and the wallet contract pays, within its limits.
- Without it, the agent key signs an authorization and pays from its own balance.
- `maxAmount` is in base units (6 decimals). The SDK refuses to sign for more.
- `getSpendingStatus(agentWallet)` reads the wallet's limits and remaining allowance.

## Try it from the command line

The repository has a script that prints each step of the flow. Run `pnpm install` and `pnpm --filter @dual-pay/sdk build` in the repository first.

```bash
AGENT_PRIVATE_KEY=0x... AGENT_WALLET_ADDRESS=0x... \
  pnpm --filter @dualpay/examples agent-pay <pay_url>
```

It shows the 402 reply, the requirements, the wallet's policy, the signed retry and the receipt. If the wallet refuses, it exits with the name of the limit:

```text
-> 402 spending_policy_violation: The contract function "payWithSignature" reverted.
   blocked on-chain by wallet policy: OverPerPaymentCap
```

## See what a pay URL asks for

You can look at any invoice's requirements with no key at all:

```bash
curl -i http://localhost:3000/v1/invoices/inv_.../pay
```

The reply is `402 Payment Required` with a `PAYMENT-REQUIRED` header and the same data in the body.

## Questions

### Does the agent need gas?

No. It only signs. DualPay's relayer submits the transaction and pays the gas.

### Will a stock x402 client work?

No. DualPay uses the x402 version 2 headers and objects, but it settles through its own contract, so its schemes are its own. Use the SDK or the MCP server.

### What stops an agent paying the wrong merchant?

The agent wallet's allowlist. The wallet only pays merchants its owner has allowed, and only for invoices DualPay has signed.
