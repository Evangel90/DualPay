import { requireSession } from "@/server/auth";
import { ApiError, route } from "@/server/http";
import { sendTestWebhook } from "@/server/webhooks";

/** POST: sends a signed `ping` event to the saved endpoint and reports how the endpoint answered. */
export const POST = route(async () => {
  const merchant = await requireSession();
  const delivery = await sendTestWebhook(merchant);
  if (!delivery) throw new ApiError(400, "no_webhook_url", "Save an endpoint URL first");
  return Response.json({
    id: delivery.id,
    status: delivery.status,
    status_code: delivery.lastStatusCode,
    error: delivery.lastError,
  });
});
