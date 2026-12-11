import { requireMerchant } from "@/server/auth";
import { ApiError, route } from "@/server/http";
import { deleteEndpoint } from "@/server/webhooks";

/** DELETE /v1/webhook_endpoints/:id — stop sending to it at once. Its queued deliveries are marked failed. */
export const DELETE = route(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const merchant = await requireMerchant(request);
  const { id } = await params;
  if (!(await deleteEndpoint(merchant.id, id))) throw new ApiError(404, "not_found", "No webhook endpoint with that ID");
  return Response.json({ id, object: "webhook_endpoint", deleted: true });
});
