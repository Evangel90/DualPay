import { requireMerchant } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { createInvoice, listInvoices, listInvoicesSchema, serializeInvoice } from "@/server/invoices";

/** POST /v1/invoices — create an invoice. Honours the Idempotency-Key header. */
export const POST = route(async (request: Request) => {
  const merchant = await requireMerchant(request);
  const { invoice, replayed } = await createInvoice(
    merchant,
    await readJson(request),
    request.headers.get("idempotency-key"),
  );
  return Response.json(serializeInvoice(invoice, merchant.name), {
    status: replayed ? 200 : 201,
    headers: replayed ? { "Idempotent-Replayed": "true" } : undefined,
  });
});

/** GET /v1/invoices?limit=&starting_after=&status= — newest first. */
export const GET = route(async (request: Request) => {
  const merchant = await requireMerchant(request);
  const query = listInvoicesSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { rows, hasMore } = await listInvoices(merchant.id, query);
  return Response.json({
    object: "list",
    data: rows.map((row) => serializeInvoice(row, merchant.name)),
    has_more: hasMore,
  });
});
