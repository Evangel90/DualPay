import { eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { requireSession } from "@/server/auth";
import { route } from "@/server/http";
import { enabledProviders, linkedAccounts } from "@/server/oauth";

/** Passkeys and linked providers for the account page, plus the providers that can be linked. */
export const GET = route(async () => {
  const merchant = await requireSession();
  const passkeys = await db
    .select({ created_at: schema.passkeys.createdAt })
    .from(schema.passkeys)
    .where(eq(schema.passkeys.merchantId, merchant.id));
  return Response.json({
    passkeys: passkeys.length,
    linked: await linkedAccounts(merchant.id),
    available: enabledProviders(),
  });
});
