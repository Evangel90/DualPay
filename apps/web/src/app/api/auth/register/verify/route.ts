import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { createSession } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { finishSignup } from "@/server/passkeys";

export const POST = route(async (request: Request) => {
  const { merchantId, apiKey } = await finishSignup((await readJson(request)) as RegistrationResponseJSON);
  await createSession(merchantId);
  // The first API key is shown once, right after signup.
  return Response.json({ merchant_id: merchantId, api_key: apiKey }, { status: 201 });
});
