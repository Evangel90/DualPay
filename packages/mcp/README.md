# @dual-pay/mcp

MCP server that lets an AI agent create and pay [DualPay](https://dualpay.up.railway.app) invoices, within on-chain spending limits, on the QDay Aevum testnet.

Tools: `create_invoice`, `get_invoice`, `pay_invoice`, `get_spending_status`.

## Use with an MCP client

```json
{
  "mcpServers": {
    "dualpay": {
      "command": "npx",
      "args": ["-y", "@dual-pay/mcp"],
      "env": {
        "DUALPAY_BASE_URL": "https://dualpay.up.railway.app",
        "DUALPAY_API_KEY": "dp_test_...",
        "AGENT_PRIVATE_KEY": "0x...",
        "AGENT_WALLET_ADDRESS": "0x..."
      }
    }
  }
}
```

`DUALPAY_API_KEY` enables `create_invoice` and `get_invoice`; `AGENT_PRIVATE_KEY` enables `pay_invoice`. `AGENT_WALLET_ADDRESS` is optional: with it, payments come from an `AgentWallet` contract and its owner's per-payment cap, daily limit and merchant list apply on-chain. The agent key needs no gas.

Source: https://github.com/Evangel90/DualPay. MIT.
