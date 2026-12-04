import { route } from "@/server/http";
import { getPublicInvoice, serializeInvoice, type InvoiceJson } from "@/server/invoices";

/** Public invoice view for the hosted checkout page. Merchant metadata is not exposed. */
export const GET = route(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { invoice, merchant } = await getPublicInvoice(id);
  const view: Partial<InvoiceJson> = serializeInvoice(invoice, merchant.name);
  delete view.metadata;
  return Response.json(view, { headers: { "cache-control": "no-store" } });
});
