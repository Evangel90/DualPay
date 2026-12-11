import { PrivyClient } from "@privy-io/node";
import { getAddress, type Address } from "viem";
import { env } from "@/lib/env";
import { ApiError } from "./http";

const cache = globalThis as unknown as { __dualpayPrivy?: PrivyClient };

function client(): PrivyClient {
  if (!process.env.NEXT_PUBLIC_PRIVY_APP_ID || !process.env.PRIVY_APP_SECRET) {
    throw new ApiError(503, "sign_in_not_configured", "Sign-in is not configured on this server (Privy app ID and secret).");
  }
  cache.__dualpayPrivy ??= new PrivyClient({ appId: env.privyAppId, appSecret: env.privyAppSecret });
  return cache.__dualpayPrivy;
}

/** Checks a Privy access token from the browser and returns the Privy user ID. */
export async function verifyPrivyToken(accessToken: unknown): Promise<string> {
  if (typeof accessToken !== "string" || !accessToken) {
    throw new ApiError(401, "unauthenticated", "Missing Privy access token");
  }
  const privy = client(); // outside the try, so "not configured" is not reported as an expired sign-in
  try {
    const claims = await privy.utils().auth().verifyAccessToken(accessToken);
    return claims.user_id;
  } catch {
    throw new ApiError(401, "unauthenticated", "Your sign-in expired. Sign in again.");
  }
}

export interface PrivyIdentity {
  userId: string;
  email: string | null;
  name: string | null;
  /** Ethereum wallets the user controls: the Privy-created wallet first, then linked external wallets. */
  wallets: { address: Address; embedded: boolean }[];
}

/** Looks the user up through Privy's API, so wallets and email come from Privy, not from the browser. */
export async function privyIdentity(userId: string): Promise<PrivyIdentity> {
  const user = await client().users()._get(userId);
  let email: string | null = null;
  let name: string | null = null;
  const wallets: PrivyIdentity["wallets"] = [];
  for (const account of user.linked_accounts) {
    const a = account as unknown as Record<string, unknown>;
    if (a.type === "wallet" && a.chain_type === "ethereum" && typeof a.address === "string") {
      wallets.push({ address: getAddress(a.address), embedded: a.wallet_client_type === "privy" });
    } else if (a.type === "email" && typeof a.address === "string") {
      email ??= a.address;
    } else if (a.type === "google_oauth" || a.type === "github_oauth") {
      email ??= typeof a.email === "string" ? a.email : null;
      name ??= typeof a.name === "string" ? a.name : typeof a.username === "string" ? a.username : null;
    }
  }
  wallets.sort((x, y) => Number(y.embedded) - Number(x.embedded));
  return { userId, email, name, wallets };
}

/**
 * Gives a user without an Ethereum wallet one, created by Privy's server API. A new passkey user gets no wallet
 * on sign-in, and creating it from the browser stalls if the browser's Privy session drops halfway.
 */
export async function ensureWallet(identity: PrivyIdentity): Promise<PrivyIdentity> {
  if (identity.wallets.length > 0) return identity;
  try {
    await client().users().pregenerateWallets(identity.userId, { wallets: [{ chain_type: "ethereum" }] });
  } catch (err) {
    // Another request (or the browser) may have created it first; the fresh lookup below shows it either way.
    console.warn("[privy] wallet creation:", (err as Error).message);
  }
  return privyIdentity(identity.userId);
}

/** Throws unless `address` is one of the user's own wallets. Payouts and refund signatures need a wallet the merchant controls. */
export function requireOwnWallet(identity: PrivyIdentity, address: string): Address {
  const match = identity.wallets.find((w) => w.address.toLowerCase() === address.toLowerCase());
  if (!match) {
    throw new ApiError(
      400,
      "payout_address_not_yours",
      "The payout address must be one of your wallets: the one created when you signed in, or a wallet you linked.",
    );
  }
  return match.address;
}

/**
 * `requireOwnWallet` against a fresh lookup. Privy's user API can lag a few seconds behind a wallet that
 * was just created or linked, so a missing address is looked up again before it is refused.
 */
export async function requireOwnWalletOf(userId: string, address: string): Promise<{ identity: PrivyIdentity; address: Address }> {
  let identity = await privyIdentity(userId);
  for (let attempt = 0; attempt < 5; attempt++) {
    if (identity.wallets.some((w) => w.address.toLowerCase() === address.toLowerCase())) break;
    await new Promise((r) => setTimeout(r, 1000));
    identity = await privyIdentity(userId);
  }
  return { identity, address: requireOwnWallet(identity, address) };
}
