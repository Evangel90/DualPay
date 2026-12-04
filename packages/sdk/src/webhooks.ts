import { createHmac, timingSafeEqual } from "node:crypto";
import type { WebhookEvent } from "./types.js";

export const WEBHOOK_SIGNATURE_HEADER = "DualPay-Signature";

/**
 * Verifies a webhook and returns the parsed event. Throws if the signature is wrong or the
 * timestamp is outside `toleranceSeconds`.
 *
 * @param rawBody   the request body exactly as received (not re-serialised JSON)
 * @param signature value of the DualPay-Signature header: `t=<unix>,v1=<hex>`
 * @param secret    the merchant's webhook signing secret (whsec_...)
 */
export function verifyWebhook(
  rawBody: string,
  signature: string | null | undefined,
  secret: string,
  toleranceSeconds = 300,
): WebhookEvent {
  const parts = new Map((signature ?? "").split(",").map((part) => part.split("=") as [string, string]));
  const timestamp = parts.get("t");
  const v1 = parts.get("v1");
  if (!timestamp || !v1) throw new Error("Malformed DualPay-Signature header");
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > toleranceSeconds) {
    throw new Error("Webhook timestamp is outside the tolerance window");
  }
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex"));
  const actual = Buffer.from(v1);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error("Webhook signature mismatch");
  }
  return JSON.parse(rawBody) as WebhookEvent;
}
