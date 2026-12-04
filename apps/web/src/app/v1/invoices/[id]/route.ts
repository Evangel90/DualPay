import { requireMerchant } from "@/server/auth";
import { route } from "@/server/http";
import { getInvoiceForMerchant, serializeInvoice } from "@/server/invoices";

/** GET /v1/invoices/:id */
export const GET = route(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const merchant = await requireMerchant(request);
  const { id } = await ctx.params;
  return Response.json(serializeInvoice(await getInvoiceForMerchant(merchant.id, id), merchant.name));
});
