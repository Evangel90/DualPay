import { z } from "zod";
import { requireMerchant } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { createEndpoint, endpointJson, listEndpoints } from "@/server/webhooks";

const createSchema = z.object({
  url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .refine((u) => {
      const parsed = new URL(u);
      return !parsed.username && !parsed.password;
    }, "url must not contain a username or password"),
});

/** POST /v1/webhook_endpoints — add an endpoint. The response is the only place its signing secret appears. */
export const POST = route(async (request: Request) => {
  const merchant = await requireMerchant(request);
  const { url } = createSchema.parse(await readJson(request));
  const endpoint = await createEndpoint(merchant.id, new URL(url).toString());
  return Response.json(endpointJson(endpoint, true), { status: 201 });
});

/** GET /v1/webhook_endpoints — the endpoints added through the API, oldest first. */
export const GET = route(async (request: Request) => {
  const merchant = await requireMerchant(request);
  const endpoints = await listEndpoints(merchant.id);
  return Response.json(
    { object: "list", data: endpoints.map((e) => endpointJson(e)), has_more: false },
    { headers: { "cache-control": "no-store" } },
  );
});
