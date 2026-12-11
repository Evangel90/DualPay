import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getAddress, isAddress, isHex, parseSignature, type Address, type Hex } from "viem";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { formatAmount, parseAmount } from "@/lib/amount";
import { erc20Abi, explorerTx } from "@/lib/chain";
import { env } from "@/lib/env";
import type { Merchant } from "./auth";
import { publicClient, relayer } from "./chain";
import { randomId } from "./crypto";
import { ApiError } from "./http";

/**
 * Gasless withdrawals. The merchant's payout wallet signs an EIP-3009 TransferWithAuthorization in the browser
 * (from = payout wallet, to = any address) and the DualPay relayer submits it. The signature fixes the sender,
 * recipient and amount, so the server can only submit it as signed. DualPay never holds the funds.
 */

/** Relayed withdrawals per merchant per rolling 24 hours: the relayer pays their gas. */
export const DAILY_WITHDRAWAL_LIMIT = 20;

function serialize(row: typeof schema.withdrawals.$inferSelect) {
  return {
    id: row.id,
    to: row.toAddress,
    amount: formatAmount(row.amount),
    status: row.status,
    tx_hash: row.txHash,
    explorer_url: explorerTx(row.txHash),
    created_at: row.createdAt.toISOString(),
  };
}

export async function withdrawalOverview(merchant: Merchant) {
  const wallet = merchant.payoutAddress as Address;
  const [balance, rows] = await Promise.all([
    publicClient().readContract({ address: env.tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [wallet] }),
    db
      .select()
      .from(schema.withdrawals)
      .where(eq(schema.withdrawals.merchantId, merchant.id))
      .orderBy(desc(schema.withdrawals.createdAt))
      .limit(10),
  ]);
  return { wallet, balance: formatAmount(balance), token: env.tokenAddress, withdrawals: rows.map(serialize) };
}

const withdrawSchema = z.object({
  to: z.string().refine((v) => isAddress(v), "to must be an address"),
  amount: z.string(),
  valid_after: z.coerce.bigint().nonnegative(),
  valid_before: z.coerce.bigint().positive(),
  nonce: z.string().refine((v) => isHex(v) && v.length === 66, "nonce must be 32 bytes of hex"),
  signature: z.string().refine((v) => isHex(v) && v.length === 132, "signature must be a 65-byte hex string"),
});

export async function withdraw(merchant: Merchant, raw: unknown) {
  const input = withdrawSchema.parse(raw);
  const relay = relayer();
  if (!relay) throw new ApiError(503, "relayer_unavailable", "This server has no relayer key configured");
  const from = merchant.payoutAddress as Address;
  const to = getAddress(input.to);
  if (to === from) throw new ApiError(400, "invalid_request", "Send to a different address than your payout wallet");
  if (to === getAddress(env.tokenAddress) || to === getAddress(env.routerAddress)) {
    throw new ApiError(400, "invalid_request", "That is a contract address; tUSD8 sent there would be lost");
  }
  let amount: bigint;
  try {
    amount = parseAmount(input.amount);
  } catch (err) {
    throw new ApiError(400, "invalid_request", (err as Error).message);
  }
  if (amount <= 0n) throw new ApiError(400, "invalid_request", "amount must be more than 0");
  if (input.valid_before * 1000n < BigInt(Date.now())) throw new ApiError(400, "signature_expired", "The signature expired. Sign again.");

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.withdrawals)
    .where(and(eq(schema.withdrawals.merchantId, merchant.id), gt(schema.withdrawals.createdAt, new Date(Date.now() - 86_400_000))));
  if (count >= DAILY_WITHDRAWAL_LIMIT) {
    throw new ApiError(429, "withdrawal_limit", `At most ${DAILY_WITHDRAWAL_LIMIT} withdrawals per 24 hours. Try again later.`);
  }

  const client = publicClient();
  const balance = await client.readContract({ address: env.tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [from] });
  if (balance < amount) throw new ApiError(409, "insufficient_balance", `Your payout wallet holds ${formatAmount(balance)} tUSD8`);

  const { v, r, s, yParity } = parseSignature(input.signature as Hex);
  const { request } = await client
    .simulateContract({
      account: relay.account,
      address: env.tokenAddress,
      abi: erc20Abi,
      functionName: "transferWithAuthorization",
      args: [from, to, amount, input.valid_after, input.valid_before, input.nonce as Hex, Number(v ?? BigInt(yParity + 27)), r, s],
    })
    .catch((err: Error & { shortMessage?: string }) => {
      // A wrong signer, altered fields, a reused nonce or an expired authorization all end here.
      throw new ApiError(400, "signature_rejected", `The withdrawal was rejected: ${err.shortMessage ?? err.message}`);
    });
  const txHash = await relay.wallet.writeContract(request);
  const id = randomId("wd");
  await db.insert(schema.withdrawals).values({
    id,
    merchantId: merchant.id,
    fromAddress: from,
    toAddress: to,
    amount,
    nonce: input.nonce,
    txHash,
    status: "submitted",
  });
  const receipt = await client.waitForTransactionReceipt({ hash: txHash });
  const status = receipt.status === "success" ? "confirmed" : "failed";
  const [row] = await db.update(schema.withdrawals).set({ status }).where(eq(schema.withdrawals.id, id)).returning();
  if (status === "failed") throw new ApiError(502, "transaction_failed", "The withdrawal transaction failed", { tx_hash: txHash });
  return serialize(row);
}
