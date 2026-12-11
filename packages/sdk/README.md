# @dual-pay/sdk

TypeScript client for [DualPay](https://dualpay.up.railway.app): non-custodial checkout where one invoice can be paid by a person in a browser or by an AI agent over x402, settling in tUSD8 on the QDay Aevum testnet.

```sh
npm install @dual-pay/sdk viem
```

## Merchant: create an invoice

```ts
import { DualPay } from "@dual-pay/sdk";

const dualpay = new DualPay({ baseUrl: "https://dualpay.up.railway.app", apiKey: process.env.DUALPAY_API_KEY! });
const invoice = await dualpay.createInvoice({ amount: "5.00", description: "Order #1001" });
console.log(invoice.checkout_url, invoice.pay_url);
```

## Agent: pay over x402

```ts
import { payInvoice } from "@dual-pay/sdk";
import { privateKeyToAccount } from "viem/accounts";

const { receipt } = await payInvoice(payUrl, { account: privateKeyToAccount(process.env.AGENT_PRIVATE_KEY as `0x${string}`) });
```

Pass `agentWallet` to pay from an `AgentWallet` contract, so its owner's on-chain spending limits apply. The agent key needs no gas either way.

## Webhooks

```ts
import { verifyWebhook } from "@dual-pay/sdk";

const event = verifyWebhook(rawBody, request.headers.get("DualPay-Signature"), process.env.DUALPAY_WEBHOOK_SECRET!);
```

API reference: https://dualpay.up.railway.app/docs. Source: https://github.com/Evangel90/DualPay. MIT.
