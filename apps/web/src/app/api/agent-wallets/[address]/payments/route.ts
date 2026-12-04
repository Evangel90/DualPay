import { desc, eq } from "drizzle-orm";
import { getAddress, isAddress } from "viem";
import { db, schema } from "@/db/client";
import { formatAmount } from "@/lib/amount";
import { ApiError, route } from "@/server/http";

/** Invoices paid by an agent wallet, newest first. This is public on-chain information. */
export const GET = route(async (_request: Request, ctx: { params: Promise<{ address: string }> }) => {
  const { address } = await ctx.params;
  if (!isAddress(address)) throw new ApiError(400, "invalid_request", "Not an address");
  const rows = await db
    .select({ invoice: schema.invoices, merchantName: schema.merchants.name })
    .from(schema.invoices)
    .innerJoin(schema.merchants, eq(schema.merchants.id, schema.invoices.merchantId))
    .where(eq(schema.invoices.payer, getAddress(address)))
    .orderBy(desc(schema.invoices.paidAt))
    .limit(20);
  return Response.json({
    data: rows.map(({ invoice, merchantName }) => ({
      invoice_id: invoice.id,
      merchant: merchantName,
      amount: formatAmount(invoice.amount),
      tx_hash: invoice.txHash,
      paid_at: invoice.paidAt?.toISOString() ?? null,
    })),
  });
});
