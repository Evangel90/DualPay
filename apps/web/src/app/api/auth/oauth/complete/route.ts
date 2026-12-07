import { readJson, route } from "@/server/http";
import { completeOAuthSignup } from "@/server/oauth";

/** Finishes a Google or GitHub sign-up with a store name and payout address. */
export const POST = route(async (request: Request) => {
  const { merchantId, apiKey } = await completeOAuthSignup(await readJson(request));
  // The first API key is shown once, right after signup.
  return Response.json({ merchant_id: merchantId, api_key: apiKey }, { status: 201 });
});
