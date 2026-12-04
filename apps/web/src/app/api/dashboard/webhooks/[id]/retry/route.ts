import { requireSession } from "@/server/auth";
import { ApiError, route } from "@/server/http";
import { retryDelivery } from "@/server/webhooks";

export const POST = route(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const merchant = await requireSession();
  if (!(await retryDelivery(merchant.id, (await ctx.params).id))) {
    throw new ApiError(404, "not_found", "No such delivery");
  }
  return Response.json({ ok: true });
});
