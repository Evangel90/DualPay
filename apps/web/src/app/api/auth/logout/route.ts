import { destroySession } from "@/server/auth";
import { route } from "@/server/http";

export const POST = route(async () => {
  await destroySession();
  return Response.json({ ok: true });
});
