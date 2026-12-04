import { requireMerchant } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { refundInvoice, serializeRefund } from "@/server/invoices";

/**
 * POST /v1/invoices/:id/refund  { "amount"?: "5.00" }
 * Submits the refund on-chain through the relayer and returns 202. The invoice status
 * changes, and invoice.refunded fires, once the InvoiceRefunded event is confirmed.
 */
export const POST = route(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const merchant = await requireMerchant(request);
  const { id } = await ctx.params;
  const { refund } = await refundInvoice(merchant, id, await readJson(request));
  return Response.json(serializeRefund(refund), { status: 202 });
});
