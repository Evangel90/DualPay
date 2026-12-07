import { getAddress, isAddress, isHex, parseEventLogs, type Hex } from "viem";
import { z } from "zod";
import { agentWalletAbi, AEVUM_CHAIN_ID, routerAbi, TOKEN_EIP712, X402_NETWORK } from "@/lib/chain";
import { env } from "@/lib/env";
import { publicClient, relayer } from "./chain";
import { ApiError } from "./http";
import { chainInvoiceOf, markInvoicePaid, serializeInvoice, type InvoiceRow } from "./invoices";
import { invoiceDigest, settleWithAuthorization } from "./settle";

/**
 * x402 v2 over HTTP: requirements go out in PAYMENT-REQUIRED, the payment comes back in
 * PAYMENT-SIGNATURE, and the settlement result is returned in PAYMENT-RESPONSE. All three
 * are base64-encoded JSON.
 *
 * QDay publishes no x402 facilitator endpoint for Aevum yet, so DualPay verifies and settles
 * payments itself through DualPayRouter. Because settlement goes through the router, the
 * schemes below are DualPay-specific rather than the stock "exact" scheme:
 *
 *  - dualpay-authorization: an EIP-3009 ReceiveWithAuthorization to the router, whose nonce
 *    is the invoice digest. Same payload shape as "exact", but bound to one invoice.
 *  - dualpay-agent-wallet: an AgentWallet's agent key signs a PayIntent; the wallet contract
 *    enforces its spending policy when the relayer submits it.
 *  - dualpay-onchain: the payer called the router itself and presents the transaction hash.
 */
export const X402_VERSION = 2;
export const HEADER_REQUIRED = "PAYMENT-REQUIRED";
export const HEADER_PAYMENT = "PAYMENT-SIGNATURE";
export const HEADER_RESPONSE = "PAYMENT-RESPONSE";

export const SCHEME_AUTHORIZATION = "dualpay-authorization";
export const SCHEME_AGENT_WALLET = "dualpay-agent-wallet";
export const SCHEME_ONCHAIN = "dualpay-onchain";

export const encodeHeader = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");

export async function paymentRequirements(invoice: InvoiceRow, merchantName: string, error?: string) {
  const chainInvoice = chainInvoiceOf(invoice);
  const digest = await invoiceDigest(invoice);
  const secondsLeft = Math.max(0, Number(chainInvoice.expiry) - Math.floor(Date.now() / 1000));
  const base = {
    network: X402_NETWORK,
    amount: invoice.amount.toString(),
    asset: env.tokenAddress,
    maxTimeoutSeconds: secondsLeft,
  };
  const invoiceExtra = {
    invoiceId: invoice.id,
    expiresAt: Number(chainInvoice.expiry),
    router: env.routerAddress,
    invoiceDigest: digest,
    invoice: {
      id: chainInvoice.id,
      merchant: chainInvoice.merchant,
      amount: chainInvoice.amount.toString(),
      expiry: Number(chainInvoice.expiry),
    },
    voucher: invoice.voucher,
  };
  return {
    x402Version: X402_VERSION,
    ...(error ? { error } : {}),
    resource: {
      url: `${env.appUrl}/v1/invoices/${invoice.id}/pay`,
      description: invoice.description ?? `Invoice ${invoice.id} from ${merchantName}`,
      mimeType: "application/json",
    },
    accepts: [
      {
        scheme: SCHEME_AUTHORIZATION,
        ...base,
        payTo: env.routerAddress,
        extra: {
          ...TOKEN_EIP712,
          assetTransferMethod: "eip3009",
          primaryType: "ReceiveWithAuthorization",
          nonce: digest,
          ...invoiceExtra,
        },
      },
      {
        scheme: SCHEME_AGENT_WALLET,
        ...base,
        payTo: invoice.merchantAddress,
        extra: {
          eip712: { name: "DualPayAgentWallet", version: "1", chainId: AEVUM_CHAIN_ID, primaryType: "PayIntent" },
          ...invoiceExtra,
        },
      },
      { scheme: SCHEME_ONCHAIN, ...base, payTo: invoice.merchantAddress, extra: invoiceExtra },
    ],
  };
}

const hex = (bytes: number) =>
  z.string().refine((v) => isHex(v) && v.length === 2 + bytes * 2, `must be a ${bytes}-byte hex string`);
const address = z.string().refine((v) => isAddress(v), "must be an address");

const paymentSchema = z.object({
  x402Version: z.literal(X402_VERSION),
  accepted: z.object({ scheme: z.string() }).loose(),
  payload: z.record(z.string(), z.unknown()),
});
const authorizationPayload = z.object({
  signature: hex(65),
  authorization: z.object({
    from: address,
    to: address,
    value: z.string(),
    validAfter: z.string().regex(/^\d+$/, "must be a decimal integer string"),
    validBefore: z.string().regex(/^\d+$/, "must be a decimal integer string"),
    nonce: hex(32),
  }),
});
const agentWalletPayload = z.object({ wallet: address, signature: hex(65) });
const onchainPayload = z.object({ transaction: hex(32) });

/** Parses part of a presented payment; a malformed one is the payer's error, reported like any other payment problem. */
function parsePayment<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ApiError(400, "invalid_payment", `${[HEADER_PAYMENT, ...issue.path].join(".")}: ${issue.message}`);
}

export function decodePayment(header: string) {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    throw new ApiError(400, "invalid_payment", `${HEADER_PAYMENT} must be base64-encoded JSON`);
  }
  return parsePayment(paymentSchema, json);
}

export interface Settlement {
  transaction: Hex;
  payer: string;
}

/** Verifies the presented payment and settles the invoice. Throws ApiError on any failure. */
export async function settlePayment(invoice: InvoiceRow, payment: ReturnType<typeof decodePayment>): Promise<Settlement> {
  switch (payment.accepted.scheme) {
    case SCHEME_AUTHORIZATION: {
      const { signature, authorization } = parsePayment(authorizationPayload, payment.payload);
      if (getAddress(authorization.to) !== getAddress(env.routerAddress)) {
        throw new ApiError(400, "invalid_payment", "authorization.to must be the router (payTo)");
      }
      if (authorization.value !== invoice.amount.toString()) {
        throw new ApiError(400, "invalid_payment", "authorization.value must equal the invoice amount");
      }
      if (authorization.nonce.toLowerCase() !== (await invoiceDigest(invoice)).toLowerCase()) {
        throw new ApiError(400, "invalid_payment", "authorization.nonce must be extra.nonce (the invoice digest)");
      }
      const { txHash, payer } = await settleWithAuthorization(invoice.id, {
        from: authorization.from,
        valid_after: BigInt(authorization.validAfter),
        valid_before: BigInt(authorization.validBefore),
        signature,
      });
      return { transaction: txHash, payer };
    }
    case SCHEME_AGENT_WALLET: {
      const { wallet, signature } = parsePayment(agentWalletPayload, payment.payload);
      return settleViaAgentWallet(invoice, getAddress(wallet), signature as Hex);
    }
    case SCHEME_ONCHAIN: {
      const { transaction } = parsePayment(onchainPayload, payment.payload);
      return confirmOnchainPayment(invoice, transaction as Hex);
    }
    default:
      throw new ApiError(400, "unsupported_scheme", `Unsupported scheme ${payment.accepted.scheme}`);
  }
}

const AGENT_WALLET_GAS_LIMIT = 600_000n;

/** Relays AgentWallet.payWithSignature. The wallet contract enforces the owner's policy. */
async function settleViaAgentWallet(invoice: InvoiceRow, wallet: `0x${string}`, signature: Hex): Promise<Settlement> {
  if (invoice.status !== "pending") throw new ApiError(409, "invoice_not_payable", `Invoice is ${invoice.status}`);
  const relay = relayer();
  if (!relay) throw new ApiError(503, "relayer_unavailable", "This server has no relayer key configured");
  const client = publicClient();
  const { request } = await client
    .simulateContract({
      account: relay.account,
      address: wallet,
      abi: agentWalletAbi,
      functionName: "payWithSignature",
      args: [chainInvoiceOf(invoice), invoice.voucher as Hex, signature],
      gas: AGENT_WALLET_GAS_LIMIT,
    })
    .catch((err: Error & { shortMessage?: string; cause?: { data?: { errorName?: string; args?: unknown[] } } }) => {
      // Surface the policy error (OverPerPaymentCap, MerchantNotAllowed, ...) to the agent.
      const policy = err.cause?.data?.errorName;
      throw new ApiError(402, policy ? "spending_policy_violation" : "settlement_rejected", err.shortMessage ?? err.message, {
        policy_error: policy ?? null,
        policy_args: err.cause?.data?.args?.map(String) ?? null,
      });
    });
  const transaction = await relay.wallet.writeContract(request);
  await requireInvoicePaidLog(invoice, transaction, wallet);
  return { transaction, payer: wallet };
}

/** Accepts a payment the payer already made on-chain, identified by its transaction hash. */
async function confirmOnchainPayment(invoice: InvoiceRow, transaction: Hex): Promise<Settlement> {
  if (invoice.status !== "pending" && invoice.txHash?.toLowerCase() !== transaction.toLowerCase()) {
    throw new ApiError(409, "invoice_not_payable", `Invoice is ${invoice.status}`);
  }
  const payer = await requireInvoicePaidLog(invoice, transaction);
  return { transaction, payer };
}

/**
 * Waits for `transaction` and requires an InvoicePaid event from our router for this invoice.
 * That event is the proof of payment, whoever sent the transaction. Marks the invoice paid.
 */
async function requireInvoicePaidLog(invoice: InvoiceRow, transaction: Hex, expectedPayer?: string): Promise<string> {
  const client = publicClient();
  const receipt = await client.waitForTransactionReceipt({ hash: transaction, timeout: 60_000 }).catch(() => {
    throw new ApiError(402, "transaction_not_found", "Transaction was not found or is not mined yet", { transaction });
  });
  if (receipt.status !== "success") throw new ApiError(402, "transaction_reverted", "Transaction reverted", { transaction });
  const paid = parseEventLogs({ abi: routerAbi, eventName: "InvoicePaid", logs: receipt.logs }).find(
    (log) =>
      log.address.toLowerCase() === env.routerAddress.toLowerCase() &&
      log.args.invoiceId.toLowerCase() === invoice.chainInvoiceId.toLowerCase(),
  );
  if (!paid) throw new ApiError(402, "payment_not_found", "Transaction does not pay this invoice", { transaction });
  if (expectedPayer && paid.args.payer.toLowerCase() !== expectedPayer.toLowerCase()) {
    throw new ApiError(402, "payment_not_found", "Invoice was paid by a different account", { transaction });
  }
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  await markInvoicePaid({
    chainInvoiceId: invoice.chainInvoiceId,
    payer: paid.args.payer,
    txHash: transaction,
    paidAt: new Date(Number(block.timestamp) * 1000),
  });
  return getAddress(paid.args.payer);
}

/** 200 body for a settled invoice. */
export function receiptBody(invoice: InvoiceRow, merchantName: string) {
  const json = serializeInvoice(invoice, merchantName);
  return {
    object: "receipt" as const,
    invoice_id: json.id,
    status: json.status,
    amount: json.amount,
    currency: json.currency,
    merchant: json.merchant,
    payer: json.payment?.payer ?? null,
    tx_hash: json.payment?.tx_hash ?? null,
    explorer_url: json.payment?.explorer_url ?? null,
    paid_at: json.payment?.paid_at ?? null,
    network: X402_NETWORK,
  };
}
