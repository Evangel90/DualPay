import { and, eq, gt, isNull, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db/client";
import { randomSecret, sha256Hex } from "./crypto";
import { ApiError } from "./http";

const SESSION_COOKIE = "dp_session";
const SESSION_DAYS = 14;

export type Merchant = typeof schema.merchants.$inferSelect;

// ------------------------------------------------------------ sessions

export async function createSession(merchantId: string): Promise<void> {
  const token = randomSecret("sess", 32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(schema.sessions).values({ tokenHash: sha256Hex(token), merchantId, expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256Hex(token)));
  jar.delete(SESSION_COOKIE);
}

export async function sessionMerchant(): Promise<Merchant | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ merchant: schema.merchants })
    .from(schema.sessions)
    .innerJoin(schema.merchants, eq(schema.merchants.id, schema.sessions.merchantId))
    .where(and(eq(schema.sessions.tokenHash, sha256Hex(token)), gt(schema.sessions.expiresAt, new Date())));
  return row?.merchant ?? null;
}

export async function requireSession(): Promise<Merchant> {
  const merchant = await sessionMerchant();
  if (!merchant) throw new ApiError(401, "unauthenticated", "Sign in to continue");
  return merchant;
}

// ------------------------------------------------------------ API keys

export const ROTATION_GRACE_MS = 24 * 3_600_000;

/** Creates a key and returns the plaintext once. Only its hash is stored. */
export async function createApiKey(merchantId: string, label: string) {
  const key = randomSecret("dp_test", 24);
  const [row] = await db
    .insert(schema.apiKeys)
    .values({
      id: `key_${sha256Hex(key).slice(0, 16)}`,
      merchantId,
      label,
      prefix: key.slice(0, 12),
      keyHash: sha256Hex(key),
    })
    .returning();
  return { key, row };
}

/** Bearer API key auth for /v1 routes. */
export async function requireApiKey(request: Request): Promise<Merchant> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!key) throw new ApiError(401, "unauthenticated", "Send your API key as: Authorization: Bearer <key>");
  const [row] = await db
    .select({ merchant: schema.merchants, keyId: schema.apiKeys.id })
    .from(schema.apiKeys)
    .innerJoin(schema.merchants, eq(schema.merchants.id, schema.apiKeys.merchantId))
    .where(
      and(
        eq(schema.apiKeys.keyHash, sha256Hex(key)),
        or(isNull(schema.apiKeys.expiresAt), gt(schema.apiKeys.expiresAt, new Date())),
      ),
    );
  if (!row) throw new ApiError(401, "invalid_api_key", "API key is invalid, revoked or expired");
  // Best-effort usage stamp; never blocks the request.
  db.update(schema.apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.apiKeys.id, row.keyId))
    .catch(() => {});
  return row.merchant;
}

/** Accepts either a dashboard session or an API key. */
export async function requireMerchant(request: Request): Promise<Merchant> {
  if (request.headers.get("authorization")) return requireApiKey(request);
  return requireSession();
}

/** Dashboard view of a key. Never includes the key itself. */
export function keyView(row: typeof schema.apiKeys.$inferSelect) {
  const expired = row.expiresAt !== null && row.expiresAt <= new Date();
  return {
    id: row.id,
    label: row.label,
    prefix: row.prefix,
    created_at: row.createdAt.toISOString(),
    last_used_at: row.lastUsedAt?.toISOString() ?? null,
    expires_at: row.expiresAt?.toISOString() ?? null,
    status: expired ? "revoked" : row.expiresAt ? "expiring" : "active",
  };
}
