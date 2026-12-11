import { eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { createSession } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { ensureWallet, privyIdentity, verifyPrivyToken } from "@/server/privy";

/**
 * Exchanges a Privy access token for a DualPay session.
 * Known user: signs in. New user: returns their wallets so they can pick a payout address.
 */
export const POST = route(async (request: Request) => {
  const { access_token } = (await readJson(request)) as { access_token?: unknown };
  const userId = await verifyPrivyToken(access_token);
  const [merchant] = await db.select().from(schema.merchants).where(eq(schema.merchants.privyUserId, userId));
  if (merchant) {
    await createSession(merchant.id);
    return Response.json({ status: "signed_in" });
  }
  const identity = await ensureWallet(await privyIdentity(userId));
  return Response.json({
    status: "new",
    email: identity.email,
    suggested_name: identity.name,
    wallets: identity.wallets.map((w) => ({ address: w.address, embedded: w.embedded })),
  });
});
