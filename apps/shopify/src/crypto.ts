import { createHmac, timingSafeEqual } from "node:crypto";

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const SHOP_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

/**
 * OAuth callback check: remove `hmac`, sort the remaining query parameters, join them as
 * a query string and compare the hex HMAC-SHA256 (keyed with the app's client secret).
 */
export function verifyOAuthHmac(query: URLSearchParams, clientSecret: string): boolean {
  const hmac = query.get("hmac");
  if (!hmac) return false;
  const message = [...query.entries()]
    .filter(([key]) => key !== "hmac")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return safeEqual(createHmac("sha256", clientSecret).update(message).digest("hex"), hmac);
}

/** Shopify webhooks: X-Shopify-Hmac-Sha256 is the base64 HMAC-SHA256 of the raw body. */
export function verifyShopifyWebhook(rawBody: string, header: string | undefined, clientSecret: string): boolean {
  if (!header) return false;
  return safeEqual(createHmac("sha256", clientSecret).update(rawBody, "utf8").digest("base64"), header);
}

/**
 * Verifies a session token from a checkout/customer-account UI extension: an HS256 JWT
 * signed with the app's client secret, with `aud` = client id and `dest` = the shop.
 * Returns the shop domain, or null if the token is invalid.
 */
export function verifySessionToken(token: string, clientId: string, clientSecret: string): string | null {
  const [header, payload, signature] = token.split(".");
  if (!header || !payload || !signature) return null;
  const expected = createHmac("sha256", clientSecret).update(`${header}.${payload}`).digest("base64url");
  if (!safeEqual(expected, signature)) return null;
  try {
    const head = JSON.parse(Buffer.from(header, "base64url").toString()) as { alg?: string };
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      aud?: string;
      dest?: string;
      exp?: number;
      nbf?: number;
    };
    const now = Date.now() / 1000;
    if (head.alg !== "HS256" || claims.aud !== clientId) return null;
    if (!claims.exp || claims.exp < now - 5 || (claims.nbf && claims.nbf > now + 5)) return null;
    const shop = (claims.dest ?? "").replace(/^https:\/\//, "");
    return SHOP_PATTERN.test(shop) ? shop : null;
  } catch {
    return null;
  }
}
