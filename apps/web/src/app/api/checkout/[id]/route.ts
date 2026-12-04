import { route } from "@/server/http";
import { getPublicInvoice, serializeInvoice } from "@/server/invoices";

/** Public invoice view for the hosted checkout page. Merchant metadata is not exposed. */
export const GET = route(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { invoice, merchant } = await getPublicInvoice(id);
  const { metadata: _metadata, ...publicView } = serializeInvoice(invoice, merchant.name);
  return Response.json(publicView, { headers: { "cache-control": "no-store" } });
});
