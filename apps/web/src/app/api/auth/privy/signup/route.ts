import { z } from "zod";
import { db, schema } from "@/db/client";
import { createApiKey, createSession } from "@/server/auth";
import { randomId, randomSecret } from "@/server/crypto";
import { ApiError, readJson, route } from "@/server/http";
import { privyIdentity, requireOwnWallet, verifyPrivyToken } from "@/server/privy";

const schemaIn = z.object({
  access_token: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  payout_address: z.string(),
});

/** Creates a merchant for a Privy user. The payout address must be one of that user's wallets. */
export const POST = route(async (request: Request) => {
  const input = schemaIn.parse(await readJson(request));
  const userId = await verifyPrivyToken(input.access_token);
  const payoutAddress = requireOwnWallet(await privyIdentity(userId), input.payout_address);
  const merchantId = randomId("mer");
  try {
    await db.insert(schema.merchants).values({
      id: merchantId,
      name: input.name,
      payoutAddress,
      privyUserId: userId,
      webhookSecret: randomSecret("whsec"),
    });
  } catch (err) {
    // Two tabs finishing at once: the unique privy_user_id stops a second account.
    if (String((err as { cause?: { code?: string }; code?: string }).cause?.code ?? (err as { code?: string }).code) === "23505") {
      throw new ApiError(409, "account_exists", "This sign-in already has an account. Sign in instead.");
    }
    throw err;
  }
  const { key } = await createApiKey(merchantId, "Default");
  await createSession(merchantId);
  // The first API key is shown once, right after signup.
  return Response.json({ merchant_id: merchantId, api_key: key }, { status: 201 });
});
