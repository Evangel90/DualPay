import { and, asc, eq, lte } from "drizzle-orm";
import { db, schema } from "@/db/client";
import type { WebhookEventType } from "@/db/schema";
import { hmacSha256Hex, randomId, randomSecret } from "./crypto";
import { ApiError } from "./http";

/** Delay before retry n (1-based). After the last entry the delivery is marked failed. */
export const RETRY_DELAYS_SECONDS = [10, 30, 120, 600, 3600];
export const SIGNATURE_HEADER = "DualPay-Signature";

/**
 * Header value: `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`.
 * Receivers recompute the HMAC over the raw body and compare in constant time.
 */
export function signPayload(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${hmacSha256Hex(secret, `${timestamp}.${body}`)}`;
}

/**
 * Queues one event for the invoice's merchant: a delivery to the URL set in the dashboard, if any, and one to each
 * endpoint added through the API. Every delivery carries the same event ID. No-op when there is nowhere to send it.
 */
export async function enqueueWebhook(
  merchant: { id: string; webhookUrl: string | null },
  type: WebhookEventType,
  invoice: { id: string } & Record<string, unknown>,
): Promise<void> {
  const endpoints = await db
    .select({ id: schema.webhookEndpoints.id, url: schema.webhookEndpoints.url })
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.merchantId, merchant.id));
  const targets = [
    ...(merchant.webhookUrl ? [{ endpointId: null, url: merchant.webhookUrl }] : []),
    ...endpoints.map((e) => ({ endpointId: e.id, url: e.url })),
  ];
  if (targets.length === 0) return;
  const eventId = randomId("evt");
  const payload = JSON.stringify({
    id: eventId,
    type,
    created: Math.floor(Date.now() / 1000),
    data: { invoice },
  });
  await db.insert(schema.webhookDeliveries).values(
    targets.map((t) => ({
      id: randomId("dlv"),
      eventId,
      endpointId: t.endpointId,
      merchantId: merchant.id,
      invoiceId: invoice.id,
      type,
      url: t.url,
      payload,
    })),
  );
}

async function attempt(delivery: typeof schema.webhookDeliveries.$inferSelect, secret: string) {
  let statusCode: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(delivery.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "DualPay-Webhooks/1.0",
        [SIGNATURE_HEADER]: signPayload(secret, delivery.payload),
        "DualPay-Event-Id": delivery.eventId ?? delivery.id,
      },
      body: delivery.payload,
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
    statusCode = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  const attempts = delivery.attempts + 1;
  if (!error) {
    await db
      .update(schema.webhookDeliveries)
      .set({ status: "delivered", attempts, lastStatusCode: statusCode, lastError: null, deliveredAt: new Date() })
      .where(eq(schema.webhookDeliveries.id, delivery.id));
    return;
  }
  const delay = RETRY_DELAYS_SECONDS[attempts - 1];
  await db
    .update(schema.webhookDeliveries)
    .set({
      status: delay === undefined ? "failed" : "pending",
      attempts,
      lastStatusCode: statusCode,
      lastError: error.slice(0, 500),
      nextAttemptAt: new Date(Date.now() + (delay ?? 0) * 1000),
    })
    .where(eq(schema.webhookDeliveries.id, delivery.id));
}

/** Sends every delivery that is due. Called on a timer by the worker. */
export async function deliverDueWebhooks(limit = 20): Promise<number> {
  const due = await db
    .select({
      delivery: schema.webhookDeliveries,
      merchantSecret: schema.merchants.webhookSecret,
      endpointSecret: schema.webhookEndpoints.secret,
    })
    .from(schema.webhookDeliveries)
    .innerJoin(schema.merchants, eq(schema.merchants.id, schema.webhookDeliveries.merchantId))
    .leftJoin(schema.webhookEndpoints, eq(schema.webhookEndpoints.id, schema.webhookDeliveries.endpointId))
    .where(
      and(eq(schema.webhookDeliveries.status, "pending"), lte(schema.webhookDeliveries.nextAttemptAt, new Date())),
    )
    .orderBy(asc(schema.webhookDeliveries.nextAttemptAt))
    .limit(limit);
  await Promise.all(
    due.map(async (d) => {
      // An API endpoint signs with its own secret. If it was deleted, the delivery stops.
      if (d.delivery.endpointId && !d.endpointSecret) return failDelivery(d.delivery.id, "Endpoint deleted");
      await attempt(d.delivery, d.endpointSecret ?? d.merchantSecret);
    }),
  );
  return due.length;
}

async function failDelivery(id: string, error: string) {
  await db
    .update(schema.webhookDeliveries)
    .set({ status: "failed", lastError: error })
    .where(and(eq(schema.webhookDeliveries.id, id), eq(schema.webhookDeliveries.status, "pending")));
}

// ------------------------------------------------------------ endpoints added through the API

export const MAX_WEBHOOK_ENDPOINTS = 10;

type EndpointRow = typeof schema.webhookEndpoints.$inferSelect;

/** API view of an endpoint. The secret is included only when it was just created. */
export function endpointJson(e: EndpointRow, withSecret = false) {
  return {
    id: e.id,
    object: "webhook_endpoint" as const,
    url: e.url,
    ...(withSecret ? { secret: e.secret } : {}),
    created_at: e.createdAt.toISOString(),
  };
}

export async function listEndpoints(merchantId: string): Promise<EndpointRow[]> {
  return db
    .select()
    .from(schema.webhookEndpoints)
    .where(eq(schema.webhookEndpoints.merchantId, merchantId))
    .orderBy(asc(schema.webhookEndpoints.createdAt));
}

export async function createEndpoint(merchantId: string, url: string): Promise<EndpointRow> {
  const existing = await listEndpoints(merchantId);
  if (existing.length >= MAX_WEBHOOK_ENDPOINTS) {
    throw new ApiError(
      409,
      "too_many_webhook_endpoints",
      `An account can have at most ${MAX_WEBHOOK_ENDPOINTS} webhook endpoints. Delete one first.`,
    );
  }
  const [row] = await db
    .insert(schema.webhookEndpoints)
    .values({ id: randomId("we"), merchantId, url, secret: randomSecret("whsec") })
    .returning();
  return row;
}

/** Deletes an endpoint. Its queued deliveries are marked failed. Returns false when there is no such endpoint. */
export async function deleteEndpoint(merchantId: string, endpointId: string): Promise<boolean> {
  const rows = await db
    .delete(schema.webhookEndpoints)
    .where(and(eq(schema.webhookEndpoints.id, endpointId), eq(schema.webhookEndpoints.merchantId, merchantId)))
    .returning({ id: schema.webhookEndpoints.id });
  if (rows.length === 0) return false;
  await db
    .update(schema.webhookDeliveries)
    .set({ status: "failed", lastError: "Endpoint deleted" })
    .where(and(eq(schema.webhookDeliveries.endpointId, endpointId), eq(schema.webhookDeliveries.status, "pending")));
  return true;
}

/** Makes a failed or pending delivery due immediately (dashboard "retry" button). */
export async function retryDelivery(merchantId: string, deliveryId: string): Promise<boolean> {
  const rows = await db
    .update(schema.webhookDeliveries)
    .set({ status: "pending", nextAttemptAt: new Date() })
    .where(and(eq(schema.webhookDeliveries.id, deliveryId), eq(schema.webhookDeliveries.merchantId, merchantId)))
    .returning({ id: schema.webhookDeliveries.id });
  return rows.length > 0;
}

/**
 * Sends a `ping` event to the merchant's endpoint right away, through the same signing and delivery code as real
 * events, and returns the recorded delivery. A ping that fails is not retried.
 */
export async function sendTestWebhook(merchant: { id: string; webhookUrl: string | null; webhookSecret: string }) {
  if (!merchant.webhookUrl) return null;
  const id = randomId("evt");
  const payload = JSON.stringify({
    id,
    type: "ping",
    created: Math.floor(Date.now() / 1000),
    data: { message: "Test event from the DualPay dashboard" },
  });
  const [delivery] = await db
    .insert(schema.webhookDeliveries)
    .values({
      id,
      eventId: id,
      merchantId: merchant.id,
      invoiceId: "test",
      type: "ping",
      url: merchant.webhookUrl,
      payload,
      // Not due yet, so the worker's timer does not also send it while this request does.
      nextAttemptAt: new Date(Date.now() + 60_000),
    })
    .returning();
  await attempt(delivery, merchant.webhookSecret);
  // A failed ping ends as `failed` instead of entering the retry schedule.
  await db
    .update(schema.webhookDeliveries)
    .set({ status: "failed" })
    .where(and(eq(schema.webhookDeliveries.id, id), eq(schema.webhookDeliveries.status, "pending")));
  const [sent] = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.id, id));
  return sent;
}
