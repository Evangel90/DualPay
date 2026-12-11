import { amountsEqual, normalizeAmount } from "./amount";
import type { DualPayInvoice } from "./client";
import { TAGS } from "./orders";
import { verifyDualPaySignature } from "./signature";
import type { DualPayOrderRecord, DualPayStore } from "./store";
import type { ShopifyAdmin } from "./shopify-admin";

/**
 * Receives DualPay's webhooks at /webhooks/dualpay?shop=… and updates Shopify orders. Mirrors DualPay_Webhook in the
 * WooCommerce plugin.
 *
 * Every request is checked against the shop's signing secret before anything else. A signed invoice.paid for this
 * shop's order, with an amount matching the order, is the only thing that marks an order paid. Events can arrive
 * more than once (DualPay-Event-Id is the same on retries), so each is handled at most once by event id and every
 * handler is safe to repeat. Any answer other than 2xx makes DualPay retry, for about an hour.
 */

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
}

interface DualPayEvent {
  id: string;
  type: string;
  created?: number;
  data?: { invoice?: Record<string, unknown>; message?: string };
}

const PAID_FINANCIAL_STATUSES = new Set(["PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);
const PAID_INVOICE_STATUSES = new Set(["paid", "partially_refunded", "refunded"]);

export async function handleDualPayWebhook(opts: {
  shop: string | null;
  rawBody: string;
  signature: string | null;
  store: DualPayStore;
  /** An Admin API client for the shop (from its offline session). */
  adminFor: (shop: string) => Promise<ShopifyAdmin>;
  now?: number;
}): Promise<WebhookResult> {
  const { shop, rawBody, store } = opts;
  if (!shop) return { status: 400, body: { error: "Missing shop" } };

  const settings = await store.getShop(shop);
  if (!settings?.webhookSecret) {
    // Not connected (yet). Answer 503 so DualPay retries once the merchant connects the app.
    return { status: 503, body: { error: "DualPay is not connected on this store" } };
  }
  if (!verifyDualPaySignature(rawBody, opts.signature, settings.webhookSecret, { now: opts.now ?? Date.now() })) {
    return { status: 400, body: { error: "Invalid signature" } };
  }

  let event: DualPayEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "Invalid event" } };
  }
  if (!event || typeof event.id !== "string" || typeof event.type !== "string") {
    return { status: 400, body: { error: "Invalid event" } };
  }
  if (await store.hasSeenEvent(shop, event.id)) {
    return { status: 200, body: { received: true, duplicate: true } };
  }

  const invoice = (event.data?.invoice ?? {}) as unknown as DualPayInvoice;
  let result: string;
  try {
    switch (event.type) {
      case "invoice.paid":
        result = await invoicePaid(shop, invoice, store, opts.adminFor);
        break;
      case "invoice.expired":
        result = await invoiceExpired(shop, invoice, store, opts.adminFor);
        break;
      case "invoice.refunded":
        result = await invoiceRefunded(shop, invoice, store, opts.adminFor);
        break;
      case "ping":
        // A test event from the DualPay dashboard: no invoice, nothing to do.
        result = "pong";
        break;
      default:
        // DualPay may add event types; ignore the ones this version does not know.
        result = "ignored";
    }
  } catch (e) {
    console.error(`DualPay webhook ${event.id} for ${shop} failed`, e);
    return { status: 500, body: { error: "Could not process the event" } };
  }

  await store.markEventSeen(shop, event.id);
  return { status: 200, body: { received: true, result } };
}

/**
 * The order record for an event's invoice, if the invoice belongs to this shop. The app created the invoice with
 * the shop and order id in its metadata, and both must still match the record.
 */
async function recordFor(
  shop: string,
  invoice: DualPayInvoice,
  store: DualPayStore,
): Promise<DualPayOrderRecord | "not this store" | "metadata mismatch"> {
  const record = await store.getOrderByInvoice(shop, String(invoice.id ?? ""));
  if (!record) return "not this store";
  const metadata = invoice.metadata ?? {};
  if (metadata.shopify_shop !== shop || metadata.shopify_order_id !== record.orderId) return "metadata mismatch";
  return record;
}

/** Marks the order paid, after checking the amount paid matches what was invoiced and what the order still owes. */
async function invoicePaid(
  shop: string,
  invoice: DualPayInvoice,
  store: DualPayStore,
  adminFor: (shop: string) => Promise<ShopifyAdmin>,
): Promise<string> {
  const record = await recordFor(shop, invoice, store);
  if (typeof record === "string") return record;
  if (record.status === "paid") return "already paid";
  const payment = invoice.payment;
  if (!payment || typeof payment !== "object" || !PAID_INVOICE_STATUSES.has(invoice.status)) return "not paid";
  if (invoice.currency && invoice.currency !== "tUSD8") return "not paid";

  const admin = await adminFor(shop);
  const order = await admin.getOrder(record.orderGid);
  if (!order) return "order not found";
  if (order.displayFinancialStatus && PAID_FINANCIAL_STATUSES.has(order.displayFinancialStatus)) {
    await store.updateOrder(shop, record.orderId, { status: "paid", txHash: payment.tx_hash ?? null });
    return "already paid";
  }

  const matchesInvoice = amountsEqual(invoice.amount, record.amount);
  const matchesOrder =
    order.outstandingCurrency === "USD" && amountsEqual(invoice.amount, order.outstandingAmount);
  if (!matchesInvoice || !matchesOrder || order.cancelledAt) {
    await store.updateOrder(shop, record.orderId, { status: "mismatch", txHash: payment.tx_hash ?? null });
    await admin.addTags(record.orderGid, [TAGS.mismatch]);
    const why = order.cancelledAt
      ? "the order was cancelled"
      : `the order now owes ${normalizeAmount(order.outstandingAmount) ?? order.outstandingAmount} ${order.outstandingCurrency}`;
    await admin.appendNote(
      record.orderGid,
      `A DualPay payment of ${invoice.amount} tUSD8 arrived (${txLink(payment.explorer_url, payment.tx_hash)}), but ${why}, so the order was NOT marked paid. Check the order, then mark it paid or refund the customer from the DualPay invoice page.`,
      order.note,
    );
    return "amount mismatch";
  }

  await admin.markAsPaid(record.orderGid);
  await store.updateOrder(shop, record.orderId, { status: "paid", txHash: payment.tx_hash ?? null });

  // The order is paid; the rest is information for the merchant and must not make DualPay resend the event.
  try {
    await admin.setMetafields(record.orderGid, { status: "paid", tx_hash: String(payment.tx_hash ?? "") });
    await admin.removeTags(record.orderGid, [TAGS.awaiting, TAGS.unpaid]);
    await admin.addTags(record.orderGid, [TAGS.paid]);
    await admin.appendNote(
      record.orderGid,
      `Paid with DualPay: ${invoice.amount} tUSD8 from ${payment.payer ?? "the customer"}, sent straight to the payout address. Transaction: ${txLink(payment.explorer_url, payment.tx_hash)}`,
      order.note,
    );
  } catch (e) {
    console.error(`DualPay: ${record.orderName} on ${shop} marked paid, but updating its details failed`, e);
  }
  return "paid";
}

/** Tags the order when its payment link expires unpaid. The order is not cancelled: the merchant decides. */
async function invoiceExpired(
  shop: string,
  invoice: DualPayInvoice,
  store: DualPayStore,
  adminFor: (shop: string) => Promise<ShopifyAdmin>,
): Promise<string> {
  const record = await recordFor(shop, invoice, store);
  if (typeof record === "string") return record;
  if (record.status !== "pending") return "ignored";
  await store.updateOrder(shop, record.orderId, { status: "expired" });
  const admin = await adminFor(shop);
  await admin.setMetafields(record.orderGid, { status: "expired" });
  await admin.removeTags(record.orderGid, [TAGS.awaiting]);
  await admin.addTags(record.orderGid, [TAGS.unpaid]);
  await admin.appendNote(
    record.orderGid,
    `The DualPay payment link (${record.invoiceId}) expired without being paid. The order was not cancelled; cancel it, or create a new invoice in the DualPay dashboard and send it to the customer.`,
  );
  return "tagged unpaid";
}

/**
 * Notes a confirmed refund on the order: one the app sent for a Shopify refund, or one made on the DualPay invoice
 * page. Either way the tUSD8 has gone back to the customer's wallet.
 */
async function invoiceRefunded(
  shop: string,
  invoice: DualPayInvoice,
  store: DualPayStore,
  adminFor: (shop: string) => Promise<ShopifyAdmin>,
): Promise<string> {
  const record = await recordFor(shop, invoice, store);
  if (typeof record === "string") return record;
  const refund = invoice.refund;
  const amount = refund?.amount ?? "an amount";
  const soFar =
    invoice.status === "refunded"
      ? "The invoice is now fully refunded."
      : `${invoice.refunded_amount ?? "Part"} of ${invoice.amount} tUSD8 has been refunded so far.`;
  const admin = await adminFor(shop);
  await admin.appendNote(
    record.orderGid,
    `DualPay refund of ${amount} tUSD8 confirmed and sent to the customer's wallet. ${soFar} Transaction: ${txLink(refund?.explorer_url, refund?.tx_hash)}. A refund made on the DualPay invoice page is not recorded as a Shopify refund; record it on the order if it was not.`,
  );
  return "noted";
}

function txLink(explorerUrl: string | undefined | null, hash: string | undefined | null): string {
  return explorerUrl || hash || "(no transaction hash)";
}
