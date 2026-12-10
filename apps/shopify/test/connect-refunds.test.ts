import { beforeEach, describe, expect, it } from "vitest";
import { DualPayApiError } from "../app/dualpay/client";
import { clampLifetime, ensureWebhookEndpoint, isConnected, dualpayWebhookUrl, publishAppUrl, saveSettings } from "../app/dualpay/connect";
import { TAGS } from "../app/dualpay/orders";
import { paymentLinkState } from "../app/dualpay/payment-link";
import { handleRefundCreated } from "../app/dualpay/refunds";
import { MemoryStore } from "../app/dualpay/store";
import { FakeDualPay, FakeShopify } from "./fakes";

const shop = "demo.myshopify.com";

describe("connecting a shop", () => {
  let store: MemoryStore;
  let dualpay: FakeDualPay;

  beforeEach(() => {
    store = new MemoryStore();
    dualpay = new FakeDualPay();
  });

  const save = (apiKey: string, appUrl = "https://one.trycloudflare.com") =>
    saveSettings({ store, shop, appUrl, clientFor: dualpay.client, apiKey, gatewayName: "Pay with DualPay", linkLifetimeHours: 24 });

  it("checks the key, registers the webhook endpoint and keeps its secret", async () => {
    expect(await save("dp_test_good")).toEqual({ ok: true, registered: true });
    const settings = (await store.getShop(shop))!;
    expect(settings.webhookUrl).toBe(dualpayWebhookUrl("https://one.trycloudflare.com", shop));
    expect(settings.webhookUrl).toBe("https://one.trycloudflare.com/webhooks/dualpay?shop=demo.myshopify.com");
    expect(settings.webhookSecret).toMatch(/^whsec_/);
    expect(dualpay.endpoints).toHaveLength(1);
    expect(isConnected(settings, "https://one.trycloudflare.com")).toBe(true);
  });

  it("refuses a key DualPay does not accept, and keeps nothing", async () => {
    const res = await save("dp_test_revoked");
    expect(res.ok).toBe(false);
    expect(res.ok ? "" : res.error).toMatch(/did not accept/);
    expect((await store.getShop(shop))?.apiKey ?? "").toBe("");
    expect(dualpay.endpoints).toHaveLength(0);
  });

  it("refuses something that is not a DualPay key without calling the API", async () => {
    expect((await save("sk_live_123")).ok).toBe(false);
    expect(dualpay.requests).toHaveLength(0);
  });

  it("does nothing when the endpoint is already current", async () => {
    await save("dp_test_good");
    const before = dualpay.requests.length;
    expect(await ensureWebhookEndpoint({ store, shop, appUrl: "https://one.trycloudflare.com", clientFor: dualpay.client })).toBe(false);
    expect(dualpay.requests.length).toBe(before);
  });

  it("re-registers when the app URL changes (a new dev tunnel) and deletes the old endpoint", async () => {
    await save("dp_test_good");
    const old = (await store.getShop(shop))!;
    expect(await ensureWebhookEndpoint({ store, shop, appUrl: "https://two.trycloudflare.com", clientFor: dualpay.client })).toBe(true);
    const now = (await store.getShop(shop))!;
    expect(now.webhookUrl).toBe("https://two.trycloudflare.com/webhooks/dualpay?shop=demo.myshopify.com");
    expect(now.webhookSecret).not.toBe(old.webhookSecret);
    expect(dualpay.endpoints.map((e) => e.url)).toEqual([now.webhookUrl]);
  });

  it("replaces an endpoint with the same URL whose secret the app does not have", async () => {
    dualpay.endpoints.push({ id: "we_manual", url: dualpayWebhookUrl("https://one.trycloudflare.com", shop), secret: "whsec_unknown" });
    await save("dp_test_good");
    expect(dualpay.endpoints.map((e) => e.id)).not.toContain("we_manual");
    expect(dualpay.endpoints).toHaveLength(1);
  });

  it("keeps the saved key when the field is left empty", async () => {
    await save("dp_test_good");
    expect((await save("")).ok).toBe(true);
    expect((await store.getShop(shop))!.apiKey).toBe("dp_test_good");
  });

  it("accepts an http app URL, since DualPay delivers to http and https", async () => {
    expect(await save("dp_test_good", "http://localhost:3400")).toEqual({ ok: true, registered: true });
    expect(dualpay.endpoints[0].url).toBe("http://localhost:3400/webhooks/dualpay?shop=demo.myshopify.com");
  });

  it("explains DualPay's endpoint limit when the account has 10 endpoints", async () => {
    for (let i = 0; i < 10; i++) dualpay.endpoints.push({ id: `we_other${i}`, url: `https://other${i}.example/hook`, secret: "whsec_x" });
    const res = await save("dp_test_good");
    expect(res.ok).toBe(false);
    expect(res.ok ? "" : res.error).toContain("The account already has 10 endpoints added through the API.");
    expect(res.ok ? "" : res.error).toContain("at most 10 endpoints");
    await expect(ensureWebhookEndpoint({ store, shop, appUrl: "https://one.trycloudflare.com", clientFor: dualpay.client })).rejects.toMatchObject({
      code: "too_many_webhook_endpoints",
      status: 409,
    });
  });

  it("removes its endpoint from the old key's account when the key changes", async () => {
    dualpay.validKeys.add("dp_test_second");
    await save("dp_test_good");
    const first = (await store.getShop(shop))!.webhookEndpointId;
    expect(await save("dp_test_second")).toEqual({ ok: true, registered: true });
    expect(dualpay.endpoints.map((e) => e.id)).not.toContain(first);
    expect(dualpay.endpoints).toHaveLength(1);
  });

  it("keeps the link lifetime within 1 hour and 7 days", () => {
    expect(clampLifetime(0)).toBe(1);
    expect(clampLifetime(24)).toBe(24);
    expect(clampLifetime(720)).toBe(168);
    expect(clampLifetime(Number.NaN)).toBe(24);
  });

  it("publishes the app URL to a shop metafield once per URL", async () => {
    const shopify = new FakeShopify();
    expect(await publishAppUrl({ store, shop, appUrl: "https://one.trycloudflare.com", admin: shopify.admin() })).toBe(true);
    expect(shopify.shopMetafields["dualpay.app_url"]).toBe("https://one.trycloudflare.com");
    expect(await publishAppUrl({ store, shop, appUrl: "https://one.trycloudflare.com", admin: shopify.admin() })).toBe(false);
  });
});

describe("refunds/create sends the refund to DualPay", () => {
  let store: MemoryStore;
  let dualpay: FakeDualPay;
  let shopify: FakeShopify;

  beforeEach(async () => {
    store = new MemoryStore();
    dualpay = new FakeDualPay();
    shopify = new FakeShopify();
    await store.saveShop(shop, { apiKey: "dp_test_good" });
    shopify.addOrder(7);
    await store.upsertOrder({
      shop,
      orderId: "7",
      orderGid: "gid://shopify/Order/7",
      orderName: "#1007",
      invoiceId: "inv_7",
      checkoutUrl: "http://localhost:3000/pay/inv_7",
      amount: "25",
      expiresAt: new Date(Date.now() + 3_600_000),
      status: "paid",
    });
  });

  const refund = { id: 55, order_id: 7, note: "Damaged", transactions: [{ kind: "refund", status: "success", amount: "5.00" }] };
  const run = (r = refund) => handleRefundCreated({ shop, refund: r, store, clientFor: dualpay.client, admin: shopify.admin() });
  const posts = () => dualpay.requests.filter((r) => r.path === "/v1/invoices/inv_7/refund");
  const note = () => shopify.orders.get("gid://shopify/Order/7")!.note ?? "";

  it("refunds the invoice in DualPay, once per Shopify refund, without an Idempotency-Key", async () => {
    expect(await run()).toBe("submitted");
    expect(await run()).toBe("already sent");
    expect(posts()).toHaveLength(1);
    expect(posts()[0].method).toBe("POST");
    expect(posts()[0].body).toEqual({ amount: "5" });
    expect(posts()[0].headers).not.toHaveProperty("idempotency-key");
    expect(dualpay.refunds).toHaveLength(1);
    const saved = (await store.getRefund(shop, "55"))!;
    expect(saved).toMatchObject({ status: "submitted", invoiceId: "inv_7", amount: "5" });
    expect(saved.refundId).toMatch(/^rf_/);
    expect(note()).toContain("sent to DualPay");
    expect(note()).toContain("https://explorer-test.qday.info/tx/0x");
  });

  it("sends a second Shopify refund on the same order as its own request", async () => {
    await run();
    expect(await run({ ...refund, id: 56 })).toBe("submitted");
    expect(posts()).toHaveLength(2);
  });

  it.each([
    ["refund_not_authorized", "open Account > Refunds and click Enable refunds"],
    ["insufficient_merchant_balance", "does not hold enough tUSD8"],
    ["invoice_not_refundable", "already fully refunded"],
    ["refund_rejected", "earlier refund is still confirming"],
  ])("explains DualPay's 409 %s on the order and does not retry", async (code, advice) => {
    dualpay.refundError = { status: 409, code, message: `DualPay says ${code}` };
    expect(await run()).toBe("refused");
    expect(posts()).toHaveLength(1);
    expect(note()).toContain(`DualPay says ${code}`);
    expect(note()).toContain(advice);
    expect(shopify.orders.get("gid://shopify/Order/7")!.tags.has(TAGS.refundFailed)).toBe(true);
    expect((await store.getRefund(shop, "55"))!.status).toBe("refused");
    // Shopify redelivers the webhook: still nothing sent again.
    dualpay.refundError = null;
    expect(await run()).toBe("already sent");
    expect(posts()).toHaveLength(1);
  });

  it("never retries a refund whose answer was lost, and tells the merchant to check by hand", async () => {
    dualpay.failNext = [502];
    expect(await run()).toBe("unknown");
    expect(posts()).toHaveLength(1);
    expect(note()).toContain("Check invoice inv_7 in the DualPay dashboard");
    expect((await store.getRefund(shop, "55"))!.status).toBe("submitting");
    expect(await run()).toBe("already sent");
    expect(posts()).toHaveLength(1);
  });

  it("never retries a refund at the client level either", async () => {
    dualpay.failNext = [500];
    await expect(dualpay.client("dp_test_good").refundInvoice("inv_7", "5")).rejects.toBeInstanceOf(DualPayApiError);
    expect(posts()).toHaveLength(1);
  });

  it("ignores refunds on orders not paid through DualPay, and refunds that return no money", async () => {
    await store.updateOrder(shop, "7", { status: "pending" });
    expect(await run()).toBe("not paid through dualpay");
    expect(await run({ ...refund, order_id: 99 })).toBe("not dualpay");
    await store.updateOrder(shop, "7", { status: "paid" });
    expect(await run({ ...refund, transactions: [] })).toBe("no money refunded");
    expect(dualpay.requests).toHaveLength(0);
  });
});

describe("payment link for the checkout extension", () => {
  it("returns the link only while the invoice is unpaid and unexpired", async () => {
    const store = new MemoryStore();
    const now = new Date("2026-11-10T12:00:00Z");
    expect(await paymentLinkState(store, shop, "7", now)).toEqual({ status: "none" });
    await store.upsertOrder({
      shop,
      orderId: "7",
      orderGid: "gid://shopify/Order/7",
      orderName: "#1007",
      invoiceId: "inv_7",
      checkoutUrl: "http://localhost:3000/pay/inv_7",
      amount: "25",
      expiresAt: new Date("2026-11-10T13:00:00Z"),
    });
    expect(await paymentLinkState(store, shop, "7", now)).toMatchObject({ status: "pending", checkout_url: "http://localhost:3000/pay/inv_7" });
    expect(await paymentLinkState(store, "other.myshopify.com", "7", now)).toEqual({ status: "none" });
    expect(await paymentLinkState(store, shop, "7", new Date("2026-11-10T14:00:00Z"))).toEqual({ status: "expired" });
    await store.updateOrder(shop, "7", { status: "paid" });
    expect(await paymentLinkState(store, shop, "7", now)).toEqual({ status: "paid" });
  });
});
