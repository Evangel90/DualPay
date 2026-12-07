import { isPositiveAmount, sumAmounts } from "./amount";
import { DualPayApiError, type DualPayClient } from "./client";
import { TAGS } from "./orders";
import type { DualPayStore } from "./store";
import type { ShopifyAdmin } from "./shopify-admin";

/**
 * refunds/create: a refund recorded in Shopify on a DualPay-paid order is sent to DualPay
 * (POST /v1/invoices/:id/refund), which returns the tUSD8 from the merchant's payout address to the customer.
 * DualPay answers 202 when the transaction is submitted; invoice.refunded confirms it later (see dualpay-webhook.ts).
 *
 * DualPay refunds take no Idempotency-Key, so each Shopify refund is claimed in the database before the request and
 * the request is never retried. If DualPay's answer is lost, the order note says to check the invoice by hand.
 */

export interface ShopifyRefundPayload {
  id: number | string;
  order_id: number | string;
  note?: string | null;
  transactions?: { amount?: string; kind?: string; status?: string }[];
}

/** The money a Shopify refund returns: its successful refund transactions. Null when it returns none. */
export function refundAmount(refund: ShopifyRefundPayload): string | null {
  const amounts = (refund.transactions ?? [])
    .filter((t) => t.kind === "refund" && (t.status === undefined || t.status === "success"))
    .map((t) => t.amount ?? "0");
  if (!amounts.length) return null;
  const total = sumAmounts(amounts);
  return total && isPositiveAmount(total) ? total : null;
}

/** What to tell the merchant when DualPay refuses a refund, by error code. */
export function refundErrorAdvice(code: string): string {
  switch (code) {
    case "refund_not_authorized":
      return "API refunds are not enabled for your payout address (or the allowance is used up). Open this invoice in the DualPay dashboard, enable API refunds once under API refunds, then refund it from that page.";
    case "insufficient_merchant_balance":
      return "Your payout address does not hold enough tUSD8 for this refund. Add tUSD8 to it, then refund from the invoice page in the DualPay dashboard.";
    case "invoice_not_refundable":
      return "The invoice is not paid, or it is already fully refunded. Check it in the DualPay dashboard.";
    case "refund_rejected":
      return "The refund would be rejected on chain, for example because an earlier refund is still confirming. Wait a minute, then refund from the invoice page in the DualPay dashboard.";
    default:
      return "Refund the customer from the invoice page in the DualPay dashboard if it is still owed.";
  }
}

export type RefundResult =
  | "not dualpay"
  | "not paid through dualpay"
  | "no money refunded"
  | "not connected"
  | "already sent"
  | "submitted"
  | "refused"
  | "unknown";

export async function handleRefundCreated(opts: {
  shop: string;
  refund: ShopifyRefundPayload;
  store: DualPayStore;
  clientFor: (apiKey: string) => DualPayClient;
  admin: ShopifyAdmin;
}): Promise<RefundResult> {
  const { shop, refund, store, admin } = opts;
  const record = await store.getOrder(shop, String(refund.order_id));
  if (!record) return "not dualpay";
  if (record.status !== "paid") return "not paid through dualpay";
  const amount = refundAmount(refund);
  if (!amount) return "no money refunded";
  const settings = await store.getShop(shop);
  if (!settings?.apiKey) return "not connected";

  const shopifyRefundId = String(refund.id);
  const claimed = await store.claimRefund({
    shop,
    shopifyRefundId,
    orderId: record.orderId,
    invoiceId: record.invoiceId,
    amount,
  });
  // Shopify delivered this refund before (or both subscriptions did): it was already sent once.
  if (!claimed) return "already sent";

  let result: RefundResult;
  let note: string;
  try {
    const created = await opts.clientFor(settings.apiKey).refundInvoice(record.invoiceId, amount);
    await store.updateRefund(shop, shopifyRefundId, {
      status: "submitted",
      refundId: created.id ?? null,
      txHash: created.tx_hash ?? null,
    });
    result = "submitted";
    note = `Refund of ${created.amount ?? amount} tUSD8 sent to DualPay (${created.id}). Transaction: ${created.explorer_url || created.tx_hash || "(no transaction hash yet)"}. It goes back to the wallet that paid; this order gets another note when it is confirmed.`;
  } catch (e) {
    if (e instanceof DualPayApiError && e.status >= 400 && e.status < 500) {
      // DualPay answered and refused: nothing was sent.
      await store.updateRefund(shop, shopifyRefundId, { status: "refused" });
      result = "refused";
      note = `Shopify recorded a refund of ${amount}, but DualPay refused it, so nothing was sent to the customer: ${e.message}. ${refundErrorAdvice(e.code)}`;
    } else {
      // No answer, or a server error: the refund may or may not have been submitted. Never resend it on our own.
      result = "unknown";
      note = `Shopify recorded a refund of ${amount}, but DualPay did not confirm the refund request (${e instanceof Error ? e.message : String(e)}). It was not sent again. Check invoice ${record.invoiceId} in the DualPay dashboard before refunding there, so the customer is not refunded twice.`;
    }
  }

  // The outcome is saved; a failure to write the note must not make Shopify resend the webhook.
  try {
    if (result !== "submitted") await admin.addTags(record.orderGid, [TAGS.refundFailed]);
    await admin.appendNote(record.orderGid, note);
  } catch (e) {
    console.error(`DualPay: refund ${shopifyRefundId} on ${shop} was ${result}, but updating the order failed`, e);
  }
  return result;
}
