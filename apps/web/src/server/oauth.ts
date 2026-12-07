import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getAddress } from "viem";
import { db, schema } from "@/db/client";
import { env } from "@/lib/env";
import { createApiKey, createSession, sessionMerchant } from "./auth";
import { randomId, randomSecret, seal, unseal } from "./crypto";
import { ApiError } from "./http";
import { signupSchema } from "./passkeys";

/**
 * Sign in with Google or GitHub (OAuth 2.0 authorization code flow).
 *
 * - Start: a signed, short-lived cookie holds the state (and, for Google, the PKCE verifier); the browser goes to
 *   the provider.
 * - Callback: the state must match. The code is exchanged server to server and the provider's stable user ID is
 *   read. If an account is linked to it, a session starts.
 * - New users: a second signed cookie holds the provider identity for 15 minutes while they choose a store name and
 *   payout address at /signup/finish, which creates the merchant.
 * - A signed-in merchant can also link a provider from the account page.
 *
 * A provider shows up only when its client ID and secret are set.
 */

export type Provider = "google" | "github";
export const PROVIDERS: Provider[] = ["google", "github"];

export const PROVIDER_LABEL: Record<Provider, string> = { google: "Google", github: "GitHub" };

const STATE_COOKIE = "dp_oauth_state";
const PENDING_COOKIE = "dp_oauth_signup";
const STATE_TTL_MS = 10 * 60_000;
const PENDING_TTL_MS = 15 * 60_000;

type Intent = "login" | "link";

interface PendingState {
  provider: Provider;
  state: string;
  verifier?: string;
  intent: Intent;
  exp: number;
}

export interface ProviderIdentity {
  provider: Provider;
  providerUserId: string;
  email: string | null;
  name: string | null;
}

interface PendingSignup extends ProviderIdentity {
  exp: number;
}

function credentials(provider: Provider) {
  const prefix = provider.toUpperCase();
  const clientId = process.env[`${prefix}_CLIENT_ID`];
  const clientSecret = process.env[`${prefix}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Providers with credentials configured, in display order. */
export function enabledProviders(): Provider[] {
  return PROVIDERS.filter((p) => credentials(p) !== null);
}

export function parseProvider(value: string): Provider {
  if (!(PROVIDERS as string[]).includes(value)) throw new ApiError(404, "unknown_provider", "Unknown sign-in provider");
  return value as Provider;
}

// GitHub Enterprise Server can be used by pointing these at it.
const githubWeb = () => (process.env.GITHUB_URL || "https://github.com").replace(/\/$/, "");
const githubApi = () => (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

const redirectUri = (provider: Provider) => `${env.appUrl}/api/auth/oauth/${provider}/callback`;

const base64url = (buf: Buffer) => buf.toString("base64url");

/** Returns the provider URL to send the browser to. */
export async function startOAuth(provider: Provider, intent: Intent): Promise<string> {
  const creds = credentials(provider);
  if (!creds) throw new ApiError(404, "provider_disabled", `${PROVIDER_LABEL[provider]} sign-in is not set up`);
  const state = base64url(randomBytes(24));
  const pending: PendingState = { provider, state, intent, exp: Date.now() + STATE_TTL_MS };

  let url: URL;
  if (provider === "google") {
    const verifier = base64url(randomBytes(32));
    pending.verifier = verifier;
    url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("code_challenge", base64url(createHash("sha256").update(verifier).digest()));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("prompt", "select_account");
  } else {
    url = new URL(`${githubWeb()}/login/oauth/authorize`);
    url.searchParams.set("scope", "read:user user:email");
    url.searchParams.set("allow_signup", "true");
  }
  url.searchParams.set("client_id", creds.clientId);
  url.searchParams.set("redirect_uri", redirectUri(provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);

  // Lax, not strict: the provider sends the browser back with a top-level GET from its own site.
  (await cookies()).set(STATE_COOKIE, seal(env.sessionSecret, pending), {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/api/auth/oauth",
    maxAge: STATE_TTL_MS / 1000,
  });
  return url.toString();
}

const secureCookies = () => process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES;

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ApiError(502, "provider_error", `The sign-in provider answered ${res.status}`);
  return (await res.json()) as T;
}

async function exchangeAndIdentify(provider: Provider, code: string, verifier?: string): Promise<ProviderIdentity> {
  const creds = credentials(provider);
  if (!creds) throw new ApiError(404, "provider_disabled", `${PROVIDER_LABEL[provider]} sign-in is not set up`);
  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    code,
    redirect_uri: redirectUri(provider),
    grant_type: "authorization_code",
  });

  if (provider === "google") {
    if (verifier) body.set("code_verifier", verifier);
    const token = await fetchJson<{ access_token?: string }>("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body,
    });
    if (!token.access_token) throw new ApiError(502, "provider_error", "Google did not return an access token");
    const user = await fetchJson<{ sub: string; email?: string; email_verified?: boolean; name?: string }>(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers: { authorization: `Bearer ${token.access_token}` } },
    );
    return {
      provider,
      providerUserId: user.sub,
      email: user.email && user.email_verified ? user.email : null,
      name: user.name ?? null,
    };
  }

  const token = await fetchJson<{ access_token?: string; error_description?: string }>(
    `${githubWeb()}/login/oauth/access_token`,
    { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body },
  );
  if (!token.access_token) throw new ApiError(502, "provider_error", token.error_description || "GitHub did not return an access token");
  const headers = { authorization: `Bearer ${token.access_token}`, accept: "application/vnd.github+json", "user-agent": "DualPay" };
  const user = await fetchJson<{ id: number; login: string; name: string | null }>(`${githubApi()}/user`, { headers });
  const emails = await fetchJson<{ email: string; primary: boolean; verified: boolean }[]>(`${githubApi()}/user/emails`, {
    headers,
  }).catch(() => []);
  const primary = emails.find((e) => e.primary && e.verified);
  return { provider, providerUserId: String(user.id), email: primary?.email ?? null, name: user.name || user.login };
}

/**
 * Handles the provider's redirect back and returns where to send the browser: the dashboard for a known account,
 * /signup/finish for a new one, or the account page after linking.
 */
export async function finishOAuth(provider: Provider, params: URLSearchParams): Promise<string> {
  const jar = await cookies();
  const pending = unseal<PendingState>(env.sessionSecret, jar.get(STATE_COOKIE)?.value);
  jar.delete({ name: STATE_COOKIE, path: "/api/auth/oauth" });

  if (params.get("error")) throw new ApiError(400, "oauth_cancelled", "Sign-in was cancelled");
  const code = params.get("code");
  if (!pending || pending.exp < Date.now() || pending.provider !== provider || !code || params.get("state") !== pending.state) {
    throw new ApiError(400, "oauth_state", "The sign-in took too long or was started in another tab. Try again.");
  }

  const identity = await exchangeAndIdentify(provider, code, pending.verifier);
  const [linked] = await db
    .select()
    .from(schema.oauthAccounts)
    .where(and(eq(schema.oauthAccounts.provider, provider), eq(schema.oauthAccounts.providerUserId, identity.providerUserId)));

  if (pending.intent === "link") {
    const merchant = await sessionMerchant();
    if (!merchant) throw new ApiError(401, "unauthenticated", "Sign in to continue");
    if (linked && linked.merchantId !== merchant.id) {
      throw new ApiError(409, "oauth_taken", `That ${PROVIDER_LABEL[provider]} account already signs in to another DualPay account`);
    }
    if (!linked) {
      await db.insert(schema.oauthAccounts).values({ ...identityRow(identity), merchantId: merchant.id });
    }
    return "/dashboard/account?linked=" + provider;
  }

  if (linked) {
    await createSession(linked.merchantId);
    return "/dashboard";
  }

  jar.set(PENDING_COOKIE, seal(env.sessionSecret, { ...identity, exp: Date.now() + PENDING_TTL_MS } satisfies PendingSignup), {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    maxAge: PENDING_TTL_MS / 1000,
  });
  return "/signup/finish";
}

const identityRow = (identity: ProviderIdentity) => ({
  provider: identity.provider,
  providerUserId: identity.providerUserId,
  email: identity.email,
});

/** The provider identity waiting for a store name and payout address, if any. */
export async function pendingSignup(): Promise<ProviderIdentity | null> {
  const pending = unseal<PendingSignup>(env.sessionSecret, (await cookies()).get(PENDING_COOKIE)?.value);
  if (!pending || pending.exp < Date.now()) return null;
  return { provider: pending.provider, providerUserId: pending.providerUserId, email: pending.email, name: pending.name };
}

/** Creates the merchant for a pending provider identity, links it, signs in and returns the first API key. */
export async function completeOAuthSignup(rawInput: unknown) {
  const identity = await pendingSignup();
  if (!identity) throw new ApiError(400, "signup_expired", "Your sign-in expired. Start again from the sign-up page.");
  const input = signupSchema.parse(rawInput);
  const merchantId = randomId("mer");

  await db.transaction(async (tx) => {
    // Two tabs finishing at once: the primary key on (provider, provider_user_id) stops a second account.
    const [existing] = await tx
      .select()
      .from(schema.oauthAccounts)
      .where(and(eq(schema.oauthAccounts.provider, identity.provider), eq(schema.oauthAccounts.providerUserId, identity.providerUserId)));
    if (existing) throw new ApiError(409, "oauth_taken", "This account is already set up. Sign in instead.");
    await tx.insert(schema.merchants).values({
      id: merchantId,
      name: input.name,
      payoutAddress: getAddress(input.payout_address),
      webhookSecret: randomSecret("whsec"),
    });
    await tx.insert(schema.oauthAccounts).values({ ...identityRow(identity), merchantId });
  });
  const { key } = await createApiKey(merchantId, "Default");
  (await cookies()).delete(PENDING_COOKIE);
  await createSession(merchantId);
  return { merchantId, apiKey: key };
}

/** Linked providers for the account page. */
export async function linkedAccounts(merchantId: string) {
  const rows = await db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.merchantId, merchantId));
  return rows.map((r) => ({ provider: r.provider, email: r.email, linked_at: r.createdAt.toISOString() }));
}

/** Unlinks a provider. Refuses if it is the merchant's only way to sign in. */
export async function unlinkAccount(merchantId: string, provider: Provider) {
  const [accounts, passkeys] = await Promise.all([
    db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.merchantId, merchantId)),
    db.select({ id: schema.passkeys.credentialId }).from(schema.passkeys).where(eq(schema.passkeys.merchantId, merchantId)),
  ]);
  if (!accounts.some((a) => a.provider === provider)) throw new ApiError(404, "not_linked", "That provider is not linked");
  if (accounts.length + passkeys.length <= 1) {
    throw new ApiError(409, "last_sign_in_method", "This is your only way to sign in. Add a passkey or another provider first.");
  }
  await db
    .delete(schema.oauthAccounts)
    .where(and(eq(schema.oauthAccounts.merchantId, merchantId), eq(schema.oauthAccounts.provider, provider)));
}
