import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { createSession } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { finishLogin } from "@/server/passkeys";

export const POST = route(async (request: Request) => {
  const merchantId = await finishLogin((await readJson(request)) as AuthenticationResponseJSON);
  await createSession(merchantId);
  return Response.json({ merchant_id: merchantId });
});
