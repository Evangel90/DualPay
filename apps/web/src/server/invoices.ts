import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { getAddress, keccak256, toHex, type Hex } from "viem";
import { z } from "zod";
import { db, schema } from "@/db/client";
import type { InvoiceStatus } from "@/db/schema";
import { formatAmount, parseAmount } from "@/lib/amount";
import { AEVUM_CHAIN_ID, erc20Abi, explorerTx, routerAbi, TOKEN_SYMBOL } from "@/lib/chain";
import { env } from "@/lib/env";
import type { Merchant } from "./auth";
import { publicClient, relayer, signVoucher } from "./chain";
import { randomId, sha256Hex } from "./crypto";
import { ApiError } from "./http";
import { enqueueWebhook } from "./webhooks";

export type InvoiceRow = typeof schema.invoices.$inferSelect;

const metadataSchema = z
  .record(z.string().max(40), z.string().max(500))
  .refine((m) => Object.keys(m).length <= 20, "metadata can hold at most 20 keys");

export const createInvoiceSchema = z.object({
  amount: z.string(),
  description: z.string().max(500).optional(),
  metadata: metadataSchema.optional(),
  return_url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  expires_in: z.number().int().min(60).max(7 * 86_400).default(1800),
});
export type CreateInvoiceInput = z.input<typeof createInvoiceSchema>;

// ------------------------------------------------------------ serialise

/** Public JSON shape of an invoice, used by the API, webhooks and the checkout page. */
export function serializeInvoice(row: InvoiceRow, merchantName: string) {
  return {
    id: row.id,
    object: "invoice" as const,
    status: row.status,
    amount: formatAmount(row.amount),
    amount_base_units: row.amount.toString(),
    currency: TOKEN_SYMBOL,
    description: row.description,
    metadata: row.metadata,
    merchant: { name: merchantName, address: row.merchantAddress },
    return_url: row.returnUrl,
    created_at: row.createdAt.toISOString(),
    expires_at: row.expiresAt.toISOString(),
    checkout_url: `${env.appUrl}/pay/${row.id}`,
    pay_url: `${env.appUrl}/v1/invoices/${row.id}/pay`,
    payment: row.txHash
      ? {
          payer: row.payer,
          tx_hash: row.txHash,
          paid_at: row.paidAt?.toISOString() ?? null,
          explorer_url: explorerTx(row.txHash),
        }
      : null,
    refunded_amount: formatAmount(row.refundedAmount),
    /** Everything a payer needs to call DualPayRouter directly. */
    chain: {
      chain_id: AEVUM_CHAIN_ID,
      router: env.routerAddress,
      token: env.tokenAddress,
      invoice: {
        id: row.chainInvoiceId,
        merchant: row.merchantAddress,
        amount: row.amount.toString(),
        expiry: Math.floor(row.expiresAt.getTime() / 1000),
      },
      voucher: row.voucher,
    },
  };
}
export type InvoiceJson = ReturnType<typeof serializeInvoice>;

export function chainInvoiceOf(row: InvoiceRow) {
  return {
    id: row.chainInvoiceId as Hex,
    merchant: row.merchantAddress as `0x${string}`,
    amount: row.amount,
    expiry: BigInt(Math.floor(row.expiresAt.getTime() / 1000)),
  };
}

// --------------------------------------------------------------- create

export async function createInvoice(
  merchant: Merchant,
  rawInput: unknown,
  idempotencyKey: string | null,
): Promise<{ invoice: InvoiceRow; replayed: boolean }> {
  const input = createInvoiceSchema.parse(rawInput);
  let amount: bigint;
  try {
    amount = parseAmount(input.amount);
  } catch (err) {
    throw new ApiError(400, "invalid_request", (err as Error).message);
  }
  if (amount <= 0n) throw new ApiError(400, "invalid_request", "amount must be greater than zero");
  if (idempotencyKey && idempotencyKey.length > 255) {
    throw new ApiError(400, "invalid_request", "Idempotency-Key must be at most 255 characters");
  }

  const requestHash = sha256Hex(JSON.stringify(input));
  if (idempotencyKey) {
    const existing = await findByIdempotencyKey(merchant.id, idempotencyKey);
    if (existing) return replay(existing, requestHash);
  }

  const id = randomId("inv");
  const chainInvoiceId = keccak256(toHex(id));
  const expiresAt = new Date((Math.floor(Date.now() / 1000) + input.expires_in) * 1000);
  const merchantAddress = getAddress(merchant.payoutAddress);
  const voucher = await signVoucher({
    id: chainInvoiceId,
    merchant: merchantAddress,
    amount,
    expiry: BigInt(expiresAt.getTime() / 1000),
  });

  const inserted = await db
    .insert(schema.invoices)
    .values({
      id,
      chainInvoiceId,
      merchantId: merchant.id,
      merchantAddress,
      amount,
      description: input.description ?? null,
      metadata: input.metadata ?? {},
      returnUrl: input.return_url ?? null,
      expiresAt,
      voucher,
      idempotencyKey,
      requestHash,
    })
    .onConflictDoNothing({ target: [schema.invoices.merchantId, schema.invoices.idempotencyKey] })
    .returning();

  if (inserted[0]) return { invoice: inserted[0], replayed: false };
  // Lost a race with a concurrent request using the same Idempotency-Key.
  const existing = await findByIdempotencyKey(merchant.id, idempotencyKey!);
  if (!existing) throw new Error("idempotent insert conflicted but no row was found");
  return replay(existing, requestHash);
}

async function findByIdempotencyKey(merchantId: string, key: string) {
  const [row] = await db
    .select()
    .from(schema.invoices)
    .where(and(eq(schema.invoices.merchantId, merchantId), eq(schema.invoices.idempotencyKey, key)));
  return row;
}

function replay(existing: InvoiceRow, requestHash: string) {
  if (existing.requestHash !== requestHash) {
    throw new ApiError(
      409,
      "idempotency_key_reused",
      "This Idempotency-Key was already used with a different request body",
    );
  }
  return { invoice: existing, replayed: true };
}

// ----------------------------------------------------------------- read

export async function getInvoiceForMerchant(merchantId: string, id: string): Promise<InvoiceRow> {
  const [row] = await db
    .select()
    .from(schema.invoices)
    .where(and(eq(schema.invoices.id, id), eq(schema.invoices.merchantId, merchantId)));
  if (!row) throw new ApiError(404, "not_found", `No invoice with id ${id}`);
  return row;
}

/** Lookup without merchant scoping, for the hosted checkout and the agent pay endpoint. */
export async function getPublicInvoice(id: string) {
  const [row] = await db
    .select({ invoice: schema.invoices, merchant: schema.merchants })
    .from(schema.invoices)
    .innerJoin(schema.merchants, eq(schema.merchants.id, schema.invoices.merchantId))
    .where(eq(schema.invoices.id, id));
  if (!row) throw new ApiError(404, "not_found", `No invoice with id ${id}`);
  return row;
}

export const listInvoicesSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  starting_after: z.string().optional(),
  status: z.enum(["pending", "paid", "expired", "partially_refunded", "refunded"]).optional(),
});

export async function listInvoices(merchantId: string, query: z.infer<typeof listInvoicesSchema>) {
  const conditions = [eq(schema.invoices.merchantId, merchantId)];
  if (query.status) conditions.push(eq(schema.invoices.status, query.status));
  if (query.starting_after) {
    const cursor = await getInvoiceForMerchant(merchantId, query.starting_after);
    conditions.push(
      sql`(${schema.invoices.createdAt}, ${schema.invoices.id}) < (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id})`,
    );
  }
  const rows = await db
    .select()
    .from(schema.invoices)
    .where(and(...conditions))
    .orderBy(desc(schema.invoices.createdAt), desc(schema.invoices.id))
    .limit(query.limit + 1);
  return { rows: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
}

// -------------------------------------------------- chain-driven updates

async function merchantOf(merchantId: string) {
  const [merchant] = await db.select().from(schema.merchants).where(eq(schema.merchants.id, merchantId));
  return merchant;
}

/** Marks an invoice paid from an InvoicePaid event. Safe to call more than once. */
export async function markInvoicePaid(event: {
  chainInvoiceId: string;
  payer: string;
  txHash: string;
  paidAt: Date;
}): Promise<InvoiceRow | null> {
  const [row] = await db
    .update(schema.invoices)
    .set({ status: "paid", payer: getAddress(event.payer), txHash: event.txHash, paidAt: event.paidAt })
    .where(
      and(
        eq(schema.invoices.chainInvoiceId, event.chainInvoiceId),
        // "expired" too: a payment mined at the very end of the window can be indexed after the sweep.
        inArray(schema.invoices.status, ["pending", "expired"]),
      ),
    )
    .returning();
  if (!row) return null;
  const merchant = await merchantOf(row.merchantId);
  await enqueueWebhook(merchant, "invoice.paid", serializeInvoice(row, merchant.name));
  return row;
}

/** Applies an InvoiceRefunded event exactly once, keyed by (txHash, logIndex). */
export async function applyRefundEvent(event: {
  chainInvoiceId: string;
  amount: bigint;
  txHash: string;
  logIndex: number;
}): Promise<void> {
  const row = await db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(schema.invoices)
      .where(eq(schema.invoices.chainInvoiceId, event.chainInvoiceId))
      .for("update");
    if (!invoice) return null;

    const known = await tx.select().from(schema.refunds).where(eq(schema.refunds.txHash, event.txHash));
    if (known.some((r) => r.logIndex === event.logIndex)) return null; // already applied
    const submitted = known.find((r) => r.logIndex === null);
    if (submitted) {
      await tx
        .update(schema.refunds)
        .set({ status: "confirmed", logIndex: event.logIndex, amount: event.amount })
        .where(eq(schema.refunds.id, submitted.id));
    } else {
      await tx.insert(schema.refunds).values({
        id: randomId("rf"),
        invoiceId: invoice.id,
        amount: event.amount,
        status: "confirmed",
        txHash: event.txHash,
        logIndex: event.logIndex,
      });
    }

    const refundedAmount = invoice.refundedAmount + event.amount;
    const status: InvoiceStatus = refundedAmount >= invoice.amount ? "refunded" : "partially_refunded";
    const [updated] = await tx
      .update(schema.invoices)
      .set({ refundedAmount, status })
      .where(eq(schema.invoices.id, invoice.id))
      .returning();
    return updated;
  });
  if (!row) return;
  const merchant = await merchantOf(row.merchantId);
  await enqueueWebhook(merchant, "invoice.refunded", {
    ...serializeInvoice(row, merchant.name),
    refund: { amount: formatAmount(event.amount), tx_hash: event.txHash, explorer_url: explorerTx(event.txHash) },
  });
}

/**
 * Expires pending invoices whose deadline is older than `chainTime`, the timestamp of the
 * last block the indexer has processed. Using chain time (not wall-clock time) means every
 * block in which the invoice could still be paid has already been indexed.
 */
export async function expireInvoices(chainTime: Date): Promise<number> {
  const rows = await db
    .update(schema.invoices)
    .set({ status: "expired" })
    .where(and(eq(schema.invoices.status, "pending"), lt(schema.invoices.expiresAt, chainTime)))
    .returning();
  for (const row of rows) {
    const merchant = await merchantOf(row.merchantId);
    await enqueueWebhook(merchant, "invoice.expired", serializeInvoice(row, merchant.name));
  }
  return rows.length;
}

// --------------------------------------------------------------- refund

export const refundSchema = z.object({ amount: z.string().optional() });

/**
 * Refunds through the relayer. DualPay never holds merchant funds: this only works after
 * the merchant has (1) called router.setRefundOperator(relayer, true) and (2) approved the
 * router to spend tUSD8. The router sends the refund from the merchant's wallet straight
 * back to the original payer. Otherwise the merchant refunds from the dashboard with their wallet.
 */
export async function refundInvoice(merchant: Merchant, id: string, rawInput: unknown) {
  const input = refundSchema.parse(rawInput);
  const invoice = await getInvoiceForMerchant(merchant.id, id);
  if (invoice.status !== "paid" && invoice.status !== "partially_refunded") {
    throw new ApiError(409, "invoice_not_refundable", `Invoice is ${invoice.status}; only paid invoices can be refunded`);
  }
  const refundable = invoice.amount - invoice.refundedAmount;
  let amount = refundable;
  if (input.amount !== undefined) {
    try {
      amount = parseAmount(input.amount);
    } catch (err) {
      throw new ApiError(400, "invalid_request", (err as Error).message);
    }
  }
  if (amount <= 0n || amount > refundable) {
    throw new ApiError(400, "invalid_request", `amount must be between 0 and ${formatAmount(refundable)}`);
  }

  const relay = relayer();
  if (!relay) throw new ApiError(503, "relayer_unavailable", "This server has no relayer key configured");
  const client = publicClient();
  const merchantAddress = invoice.merchantAddress as `0x${string}`;
  const [isOperator, allowance, balance] = await Promise.all([
    client.readContract({
      address: env.routerAddress,
      abi: routerAbi,
      functionName: "isRefundOperator",
      args: [merchantAddress, relay.account.address],
    }),
    client.readContract({
      address: env.tokenAddress,
      abi: erc20Abi,
      functionName: "allowance",
      args: [merchantAddress, env.routerAddress],
    }),
    client.readContract({ address: env.tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [merchantAddress] }),
  ]);
  if (!isOperator || allowance < amount) {
    throw new ApiError(
      409,
      "refund_not_authorized",
      "API refunds are not enabled for this payout address. Enable them in the dashboard (authorises the DualPay relayer and approves the router), or refund from the invoice page with your wallet.",
      { operator: relay.account.address, router: env.routerAddress, allowance: allowance.toString() },
    );
  }
  if (balance < amount) {
    throw new ApiError(409, "insufficient_merchant_balance", "The payout address does not hold enough tUSD8 to refund");
  }

  const { request } = await client
    .simulateContract({
      account: relay.account,
      address: env.routerAddress,
      abi: routerAbi,
      functionName: "refund",
      args: [invoice.chainInvoiceId as Hex, amount],
    })
    .catch((err: Error & { shortMessage?: string; cause?: { data?: { errorName?: string } } }) => {
      // For example a second refund sent before the first is confirmed, which would exceed what is refundable.
      throw new ApiError(409, "refund_rejected", err.shortMessage ?? err.message, {
        contract_error: err.cause?.data?.errorName ?? null,
      });
    });
  const txHash = await relay.wallet.writeContract(request);
  const [refund] = await db
    .insert(schema.refunds)
    .values({ id: randomId("rf"), invoiceId: invoice.id, amount, status: "submitted", txHash })
    .returning();
  return { refund, invoice };
}

export function serializeRefund(refund: typeof schema.refunds.$inferSelect) {
  return {
    id: refund.id,
    object: "refund" as const,
    invoice: refund.invoiceId,
    amount: formatAmount(refund.amount),
    status: refund.status,
    tx_hash: refund.txHash,
    explorer_url: explorerTx(refund.txHash),
    created_at: refund.createdAt.toISOString(),
  };
}
