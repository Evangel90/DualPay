import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { formatAmount } from "@/lib/amount";
import { TOKEN_SYMBOL } from "@/lib/chain";
import { requireSession } from "@/server/auth";
import { route } from "@/server/http";

const PAID = sql`${schema.invoices.status} in ('paid', 'partially_refunded', 'refunded')`;

/** GET: totals for the dashboard overview and the facts behind the getting-started checklist. */
export const GET = route(async () => {
  const merchant = await requireSession();
  const [totals] = await db
    .select({
      invoices: sql<number>`count(*)::int`,
      paid: sql<number>`(count(*) filter (where ${PAID}))::int`,
      pending: sql<number>`(count(*) filter (where ${schema.invoices.status} = 'pending'))::int`,
      expired: sql<number>`(count(*) filter (where ${schema.invoices.status} = 'expired'))::int`,
      refundedInvoices: sql<number>`(count(*) filter (where ${schema.invoices.refundedAmount} > 0))::int`,
      received: sql<string>`coalesce(sum(${schema.invoices.amount}) filter (where ${PAID}), 0)::text`,
      refunded: sql<string>`coalesce(sum(${schema.invoices.refundedAmount}), 0)::text`,
      pendingAmount: sql<string>`coalesce(sum(${schema.invoices.amount}) filter (where ${schema.invoices.status} = 'pending'), 0)::text`,
    })
    .from(schema.invoices)
    .where(eq(schema.invoices.merchantId, merchant.id));
  const [keys] = await db
    .select({ active: sql<number>`count(*)::int` })
    .from(schema.apiKeys)
    .where(
      and(
        eq(schema.apiKeys.merchantId, merchant.id),
        or(isNull(schema.apiKeys.expiresAt), gt(schema.apiKeys.expiresAt, new Date())),
      ),
    );
  const received = BigInt(totals.received);
  const refunded = BigInt(totals.refunded);
  return Response.json({
    currency: TOKEN_SYMBOL,
    received: formatAmount(received),
    refunded: formatAmount(refunded),
    net: formatAmount(received - refunded),
    pending_amount: formatAmount(BigInt(totals.pendingAmount)),
    counts: {
      invoices: totals.invoices,
      paid: totals.paid,
      pending: totals.pending,
      expired: totals.expired,
      refunded: totals.refundedInvoices,
    },
    active_api_keys: keys.active,
    webhook_url_set: Boolean(merchant.webhookUrl),
  });
});
