import { requireSession } from "@/server/auth";
import { ApiError, route } from "@/server/http";
import { privyIdentity } from "@/server/privy";

/** The signed-in merchant's wallets (from Privy), for choosing a payout address. */
export const GET = route(async () => {
  const merchant = await requireSession();
  if (!merchant.privyUserId) throw new ApiError(409, "no_privy_user", "This account predates Privy sign-in");
  const identity = await privyIdentity(merchant.privyUserId);
  return Response.json({ wallets: identity.wallets });
});
