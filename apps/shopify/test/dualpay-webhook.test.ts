import { beforeEach, describe, expect, it } from "vitest";
import { handleDualPayWebhook } from "../app/dualpay/dualpay-webhook";
import { TAGS } from "../app/dualpay/orders";
import { signDualPayPayload } from "../app/dualpay/signature";
import { MemoryStore } from "../app/dualpay/store";
import { FakeShopify } from "./fakes";

const shop = "demo.myshopify.com";
const secret = "whsec_demo";
const now = 1_800_000_000_000;
const txHash = `0x${"de".repeat(32)}`;

/** The invoice object as DualPay sends it in data.invoice, for the app's order 7. */
function invoice(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "inv_7",
    object: "invoice",
    status: "pending",
    amount: "25.00",
    currency: "tUSD8",
    description: "Order #1007",
    metadata: { shopify_shop: shop, shopify_order_id: "7", order: "#1007" },
    return_url: null,
    checkout_url: "http://localhost:3000/pay/inv_7",
    payment: null,
    refunded_amount: "0.00",
    ...extra,
  };
}

function paidEvent(invoiceId: string, amount: string, eventId = "evt_paid_1") {
  return {
    id: eventId,
    type: "invoice.paid",
    created: now / 1000,
    data: {
      invoice: invoice({
        id: invoiceId,
        status: "paid",
        amount,
        payment: {
          payer: "0xabc",
          tx_hash: txHash,
          paid_at: "2027-01-15T08:00:00.000Z",
          explorer_url: `https://explorer-test.qday.info/tx/${txHash}`,
        },
      }),
    },
  };
}

describe("DualPay webhooks", () => {
  let store: MemoryStore;
  let shopify: FakeShopify;

  const deliver = (event: unknown, opts: { secret?: string; shop?: string | null; t?: number } = {}) => {
    const raw = JSON.stringify(event);
    return handleDualPayWebhook({
      shop: opts.shop === undefined ? shop : opts.shop,
      rawBody: raw,
      signature: signDualPayPayload(raw, opts.secret ?? secret, opts.t ?? now / 1000),
      store,
      adminFor: async () => shopify.admin(),
      now,
    });
  };

  beforeEach(async () => {
    store = new MemoryStore();
    shopify = new FakeShopify();
    await store.saveShop(shop, { apiKey: "dp_test_good", webhookSecret: secret });
    shopify.addOrder(7, "25.00");
    await store.upsertOrder({
      shop,
      orderId: "7",
      orderGid: "gid://shopify/Order/7",
      orderName: "#1007",
      invoiceId: "inv_7",
      checkoutUrl: "http://localhost:3000/pay/inv_7",
      amount: "25",
      expiresAt: new Date(now + 3_600_000),
    });
  });

  it("marks the order paid on a signed invoice.paid with the matching amount", async () => {
    const res = await deliver(paidEvent("inv_7", "25.00"));
    expect(res).toEqual({ status: 200, body: { received: true, result: "paid" } });
    expect(shopify.count("DualPayMarkAsPaid")).toBe(1);
    const order = shopify.orders.get("gid://shopify/Order/7")!;
    expect(order.displayFinancialStatus).toBe("PAID");
    expect(order.tags.has(TAGS.paid)).toBe(true);
    expect(order.note).toContain(`https://explorer-test.qday.info/tx/${txHash}`);
    expect(order.note).toContain("25.00 tUSD8");
    expect(order.metafields["dualpay.tx_hash"]).toBe(txHash);
    expect((await store.getOrder(shop, "7"))!.status).toBe("paid");
    expect((await store.getOrder(shop, "7"))!.txHash).toBe(txHash);
  });

  it("ignores a redelivered event", async () => {
    await deliver(paidEvent("inv_7", "25"));
    const res = await deliver(paidEvent("inv_7", "25"));
    expect(res.body).toEqual({ received: true, duplicate: true });
    expect(shopify.count("DualPayMarkAsPaid")).toBe(1);
  });

  it("does not mark paid twice for a second paid event (new event id)", async () => {
    await deliver(paidEvent("inv_7", "25", "evt_a"));
    const res = await deliver(paidEvent("inv_7", "25", "evt_b"));
    expect(res.body.result).toBe("already paid");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(1);
  });

  it("rejects a bad signature, a wrong secret or an old timestamp without touching the order", async () => {
    const raw = JSON.stringify(paidEvent("inv_7", "25"));
    const tampered = await handleDualPayWebhook({
      shop,
      rawBody: raw.replace('"25"', '"1"'),
      signature: signDualPayPayload(raw, secret, now / 1000),
      store,
      adminFor: async () => shopify.admin(),
      now,
    });
    expect(tampered.status).toBe(400);
    expect((await deliver(paidEvent("inv_7", "25"), { secret: "whsec_other" })).status).toBe(400);
    expect((await deliver(paidEvent("inv_7", "25"), { t: now / 1000 - 600 })).status).toBe(400);
    const unsigned = await handleDualPayWebhook({ shop, rawBody: raw, signature: null, store, adminFor: async () => shopify.admin(), now });
    expect(unsigned.status).toBe(400);
    expect(shopify.calls).toHaveLength(0);
  });

  it("answers 503 when the shop is not connected, so DualPay retries later", async () => {
    expect((await deliver(paidEvent("inv_7", "25"), { shop: "other.myshopify.com" })).status).toBe(503);
    expect((await deliver(paidEvent("inv_7", "25"), { shop: null })).status).toBe(400);
  });

  it("does not mark paid when the paid amount differs from the invoice", async () => {
    const res = await deliver(paidEvent("inv_7", "2.5"));
    expect(res.body.result).toBe("amount mismatch");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(0);
    expect(shopify.orders.get("gid://shopify/Order/7")!.tags.has(TAGS.mismatch)).toBe(true);
  });

  it("does not mark paid when the order total changed after the invoice was created", async () => {
    shopify.orders.get("gid://shopify/Order/7")!.outstanding = "30.00";
    const res = await deliver(paidEvent("inv_7", "25"));
    expect(res.body.result).toBe("amount mismatch");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(0);
    expect(shopify.orders.get("gid://shopify/Order/7")!.note).toContain("NOT marked paid");
  });

  it("does not mark paid when the invoice is not actually paid", async () => {
    const event = paidEvent("inv_7", "25");
    event.data.invoice.status = "pending";
    expect((await deliver(event)).body.result).toBe("not paid");
    const noPayment = paidEvent("inv_7", "25", "evt_2");
    noPayment.data.invoice.payment = null;
    expect((await deliver(noPayment)).body.result).toBe("not paid");
    const otherCurrency = paidEvent("inv_7", "25", "evt_3");
    otherCurrency.data.invoice.currency = "USDC";
    expect((await deliver(otherCurrency)).body.result).toBe("not paid");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(0);
  });

  it("accepts a paid event that arrives after a partial refund", async () => {
    const event = paidEvent("inv_7", "25");
    event.data.invoice.status = "partially_refunded";
    expect((await deliver(event)).body.result).toBe("paid");
  });

  it("ignores invoices from other stores", async () => {
    const res = await deliver(paidEvent("inv_unknown", "25"));
    expect(res.body.result).toBe("not this store");
    expect(shopify.calls).toHaveLength(0);
  });

  it("does not mark paid when the invoice metadata names another shop or order", async () => {
    const otherOrder = paidEvent("inv_7", "25");
    otherOrder.data.invoice.metadata = { shopify_shop: shop, shopify_order_id: "8", order: "#1008" };
    expect((await deliver(otherOrder)).body.result).toBe("metadata mismatch");
    const otherShop = paidEvent("inv_7", "25", "evt_other_shop");
    otherShop.data.invoice.metadata = { shopify_shop: "other.myshopify.com", shopify_order_id: "7" };
    expect((await deliver(otherShop)).body.result).toBe("metadata mismatch");
    const none = paidEvent("inv_7", "25", "evt_no_metadata");
    none.data.invoice.metadata = {};
    expect((await deliver(none)).body.result).toBe("metadata mismatch");
    expect(shopify.calls).toHaveLength(0);
  });

  it("does not call orderMarkAsPaid when Shopify already shows the order paid", async () => {
    shopify.orders.get("gid://shopify/Order/7")!.displayFinancialStatus = "PAID";
    expect((await deliver(paidEvent("inv_7", "25"))).body.result).toBe("already paid");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(0);
  });

  it("answers 500 when Shopify fails, so DualPay retries, and succeeds on the retry", async () => {
    const original = shopify.graphql;
    shopify.graphql = async () => ({ json: async () => ({ errors: [{ message: "Throttled" }] }) });
    expect((await deliver(paidEvent("inv_7", "25"))).status).toBe(500);
    shopify.graphql = original;
    expect((await deliver(paidEvent("inv_7", "25"))).body.result).toBe("paid");
  });

  it("tags the order unpaid on invoice.expired, without cancelling it", async () => {
    const res = await deliver({ id: "evt_exp", type: "invoice.expired", data: { invoice: invoice({ status: "expired" }) } });
    expect(res.body.result).toBe("tagged unpaid");
    const order = shopify.orders.get("gid://shopify/Order/7")!;
    expect(order.tags.has(TAGS.unpaid)).toBe(true);
    expect(order.cancelledAt).toBeNull();
    expect((await store.getOrder(shop, "7"))!.status).toBe("expired");
  });

  it("ignores invoice.expired for a paid order", async () => {
    await deliver(paidEvent("inv_7", "25"));
    const res = await deliver({ id: "evt_exp", type: "invoice.expired", data: { invoice: invoice({ status: "expired" }) } });
    expect(res.body.result).toBe("ignored");
    expect(shopify.orders.get("gid://shopify/Order/7")!.tags.has(TAGS.unpaid)).toBe(false);
  });

  it("adds a note on invoice.refunded, partial and full", async () => {
    const refundTx = `0x${"fe".repeat(32)}`;
    const partial = await deliver({
      id: "evt_rf1",
      type: "invoice.refunded",
      data: {
        invoice: invoice({
          status: "partially_refunded",
          refunded_amount: "5.00",
          refund: { amount: "5.00", tx_hash: refundTx, explorer_url: `https://explorer-test.qday.info/tx/${refundTx}` },
        }),
      },
    });
    expect(partial.body.result).toBe("noted");
    let note = shopify.orders.get("gid://shopify/Order/7")!.note!;
    expect(note).toContain(`https://explorer-test.qday.info/tx/${refundTx}`);
    expect(note).toContain("5.00 of 25.00 tUSD8 has been refunded so far");

    const full = await deliver({
      id: "evt_rf2",
      type: "invoice.refunded",
      data: { invoice: invoice({ status: "refunded", refunded_amount: "25.00", refund: { amount: "20.00", tx_hash: "0xfeed" } }) },
    });
    expect(full.body.result).toBe("noted");
    note = shopify.orders.get("gid://shopify/Order/7")!.note!;
    expect(note).toContain("refund of 20.00 tUSD8");
    expect(note).toContain("fully refunded");
    expect(shopify.count("DualPayMarkAsPaid")).toBe(0);
  });

  it("answers ping and ignores unknown event types", async () => {
    expect((await deliver({ id: "evt_ping", type: "ping", data: { message: "Test event from DualPay" } })).body.result).toBe("pong");
    expect((await deliver({ id: "evt_new", type: "invoice.something_new", data: {} })).body.result).toBe("ignored");
    expect(shopify.calls).toHaveLength(0);
  });
});
