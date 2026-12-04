#!/usr/bin/env node
/**
 * DualPay MCP server (stdio).
 *
 * Environment:
 *   DUALPAY_BASE_URL      DualPay server, e.g. http://localhost:3000            (required)
 *   DUALPAY_API_KEY       merchant API key; enables create_invoice / get_invoice
 *   AGENT_PRIVATE_KEY     the agent's key; enables pay_invoice
 *   AGENT_WALLET_ADDRESS  AgentWallet contract to pay from; its on-chain policy then
 *                         caps what this agent can spend. Without it, pay_invoice spends
 *                         the agent key's own tUSD8.
 *   AEVUM_RPC_URL         optional RPC override
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { DualPay, DualPayError, getPaymentRequirements, getSpendingStatus, payInvoice } from "@dualpay/sdk";
import { isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { z } from "zod";

const baseUrl = process.env.DUALPAY_BASE_URL?.replace(/\/$/, "");
if (!baseUrl) {
  console.error("DUALPAY_BASE_URL is required");
  process.exit(1);
}
const merchant = process.env.DUALPAY_API_KEY ? new DualPay({ apiKey: process.env.DUALPAY_API_KEY, baseUrl }) : null;
const agentAccount = process.env.AGENT_PRIVATE_KEY
  ? privateKeyToAccount(process.env.AGENT_PRIVATE_KEY as `0x${string}`)
  : null;
const agentWallet = process.env.AGENT_WALLET_ADDRESS as `0x${string}` | undefined;
if (agentWallet && !isAddress(agentWallet)) {
  console.error("AGENT_WALLET_ADDRESS is not a valid address");
  process.exit(1);
}
const rpcUrl = process.env.AEVUM_RPC_URL;

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (err: unknown) => {
  const body =
    err instanceof DualPayError
      ? { error: err.message, code: err.code, status: err.status, details: err.details }
      : { error: err instanceof Error ? err.message : String(err) };
  return { content: [{ type: "text" as const, text: JSON.stringify(body, null, 2) }], isError: true };
};
const guard = async (action: () => Promise<unknown>) => {
  try {
    return ok(await action());
  } catch (err) {
    return fail(err);
  }
};

/** Accepts an invoice id (inv_...) or a full pay URL. */
const payUrlOf = (invoice: string) => (invoice.startsWith("http") ? invoice : `${baseUrl}/v1/invoices/${invoice}/pay`);

const server = new McpServer({ name: "dualpay", version: "0.1.0" });

server.registerTool(
  "create_invoice",
  {
    title: "Create invoice",
    description:
      "Merchant side: create a tUSD8 invoice. Returns the invoice with a checkout_url for people and a pay_url for agents. Requires DUALPAY_API_KEY.",
    inputSchema: {
      amount: z.string().describe('Decimal tUSD8 amount, e.g. "12.50"'),
      description: z.string().optional().describe("What the payment is for"),
      expires_in: z.number().int().min(60).optional().describe("Seconds until expiry (default 1800)"),
      metadata: z.record(z.string(), z.string()).optional().describe("Free-form key/value pairs stored with the invoice"),
      idempotency_key: z.string().optional().describe("Reuse the same key when retrying to avoid duplicates"),
    },
  },
  ({ idempotency_key, ...params }) =>
    guard(async () => {
      if (!merchant) throw new Error("DUALPAY_API_KEY is not set, so this server cannot act as a merchant");
      return merchant.createInvoice(params, { idempotencyKey: idempotency_key });
    }),
);

server.registerTool(
  "get_invoice",
  {
    title: "Get invoice",
    description:
      "Look up an invoice by id or pay URL. With a merchant key, returns the full invoice; otherwise returns what a payer sees: the receipt if paid, or the amount, merchant and expiry still due.",
    inputSchema: { invoice: z.string().describe("Invoice id (inv_...) or pay URL") },
  },
  ({ invoice }) =>
    guard(async () => {
      if (merchant && !invoice.startsWith("http")) return merchant.getInvoice(invoice);
      const result = await getPaymentRequirements(payUrlOf(invoice));
      if ("receipt" in result) return result.receipt;
      const first = result.required.accepts[0];
      return {
        status: "payment_required",
        invoice_id: first.extra.invoiceId,
        description: result.required.resource.description,
        amount_base_units: first.amount,
        amount: (Number(first.amount) / 1e6).toFixed(2),
        currency: "tUSD8",
        merchant_address: first.extra.invoice.merchant,
        expires_at: new Date(first.extra.expiresAt * 1000).toISOString(),
        network: first.network,
      };
    }),
);

server.registerTool(
  "pay_invoice",
  {
    title: "Pay invoice",
    description:
      "Pay an invoice over HTTP 402 and return the receipt. Pays from the configured AgentWallet when set (its on-chain per-payment cap, daily limit and merchant allowlist apply; a breach is returned as spending_policy_violation), otherwise from the agent key's own balance. Call get_spending_status first if unsure whether a payment fits the limits.",
    inputSchema: {
      invoice: z.string().describe("Invoice id (inv_...) or pay URL"),
      max_amount: z.string().optional().describe('Refuse to pay more than this decimal tUSD8 amount, e.g. "20"'),
    },
  },
  ({ invoice, max_amount }) =>
    guard(async () => {
      if (!agentAccount) throw new Error("AGENT_PRIVATE_KEY is not set, so this server cannot pay");
      return payInvoice(payUrlOf(invoice), {
        account: agentAccount,
        agentWallet,
        maxAmount: max_amount === undefined ? undefined : BigInt(Math.round(Number(max_amount) * 1e6)),
      });
    }),
);

server.registerTool(
  "get_spending_status",
  {
    title: "Get spending status",
    description:
      "Read the agent wallet's on-chain policy and usage: balance, per-payment cap, daily limit, amount spent in the last 24 hours, remaining allowance, expiry and whether it is revoked. Optionally checks whether a merchant address is on the allowlist.",
    inputSchema: {
      merchant: z.string().optional().describe("Merchant payout address to check against the allowlist"),
    },
  },
  ({ merchant: merchantAddress }) =>
    guard(async () => {
      if (!agentWallet) {
        throw new Error("AGENT_WALLET_ADDRESS is not set: this agent pays from its own key and has no on-chain limits");
      }
      if (merchantAddress && !isAddress(merchantAddress)) throw new Error("merchant must be an address");
      return getSpendingStatus(agentWallet, { rpcUrl, merchant: merchantAddress as `0x${string}` | undefined });
    }),
);

await server.connect(new StdioServerTransport());
