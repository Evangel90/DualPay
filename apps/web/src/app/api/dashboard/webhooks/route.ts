import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { requireSession, type Merchant } from "@/server/auth";
import { randomSecret } from "@/server/crypto";
import { readJson, route } from "@/server/http";
import { endpointJson, listEndpoints, SIGNATURE_HEADER } from "@/server/webhooks";

async function view(merchant: Merchant) {
  const deliveries = await db
    .select()
    .from(schema.webhookDeliveries)
    .where(eq(schema.webhookDeliveries.merchantId, merchant.id))
    .orderBy(desc(schema.webhookDeliveries.createdAt))
    .limit(50);
  return {
    url: merchant.webhookUrl,
    secret: merchant.webhookSecret,
    signature_header: SIGNATURE_HEADER,
    // Added by apps through the API, such as the Shopify app or the WooCommerce plugin.
    endpoints: (await listEndpoints(merchant.id)).map((e) => endpointJson(e)),
    deliveries: deliveries.map((d) => ({
      id: d.id,
      type: d.type,
      invoice: d.invoiceId,
      url: d.url,
      status: d.status,
      attempts: d.attempts,
      last_status_code: d.lastStatusCode,
      last_error: d.lastError,
      next_attempt_at: d.status === "pending" ? d.nextAttemptAt.toISOString() : null,
      delivered_at: d.deliveredAt?.toISOString() ?? null,
      created_at: d.createdAt.toISOString(),
      payload: d.payload,
    })),
  };
}

export const GET = route(async () => Response.json(await view(await requireSession())));

const patchSchema = z.object({
  url: z.union([z.url({ protocol: /^https?$/ }).max(2000), z.literal(""), z.null()]).optional(),
  rotate_secret: z.boolean().optional(),
});

/** PATCH { url?, rotate_secret? } — set or clear the endpoint, or issue a new signing secret. */
export const PATCH = route(async (request: Request) => {
  const merchant = await requireSession();
  const input = patchSchema.parse(await readJson(request));
  const [updated] = await db
    .update(schema.merchants)
    .set({
      webhookUrl: input.url === undefined ? merchant.webhookUrl : input.url || null,
      webhookSecret: input.rotate_secret ? randomSecret("whsec") : merchant.webhookSecret,
    })
    .where(eq(schema.merchants.id, merchant.id))
    .returning();
  return Response.json(await view(updated));
});
