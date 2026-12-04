import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "shpss_test_secret";
const DUALPAY_SECRET = "whsec_test";
const SHOP = "demo-store.myshopify.com";

process.env.SHOPIFY_CLIENT_ID = "client-id";
process.env.SHOPIFY_CLIENT_SECRET = SECRET;
process.env.SHOPIFY_APP_URL = "https://app.example.com";
process.env.DUALPAY_BASE_URL = "http://dualpay.test";
process.env.DUALPAY_API_KEY = "dp_test_key";
process.env.DUALPAY_WEBHOOK_SECRET = DUALPAY_SECRET;
process.env.DATA_FILE = join(mkdtempSync(join(tmpdir(), "dualpay-shopify-")), "store.json");

const { app } = await import("./app.js");
const { verifyOAuthHmac, verifySessionToken } = await import("./crypto.js");
const { store } = await import("./store.js");

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const shopifyHmac = (body: string) => createHmac("sha256", SECRET).update(body).digest("base64");
const dualpaySignature = (body: string) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", DUALPAY_SECRET).update(`${t}.${body}`).digest("hex")}`;
};

const order = {
  id: 1001,
  admin_graphql_api_id: "gid://shopify/Order/1001",
  name: "#1001",
  email: "ada@example.com",
  currency: "USD",
  total_price: "25.00",
  total_outstanding: "25.00",
  payment_gateway_names: ["Pay with tUSD8 (DualPay)"],
  order_status_url: "https://demo-store.myshopify.com/orders/abc",
};
const invoice = {
  id: "inv_1",
  amount: "25.00",
  checkout_url: "http://dualpay.test/pay/inv_1",
  metadata: { source: "shopify", shop: SHOP, order_id: "1001", order_name: "#1001" },
  payment: { tx_hash: "0xabc", explorer_url: "https://explorer/tx/0xabc" },
};

/** Records every outgoing request; answers DualPay and Shopify Admin calls. */
let calls: { url: string; body: string }[] = [];
beforeEach(() => {
  calls = [];
  store.saveShop({ shop: SHOP, accessToken: "shpat_test" });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body ?? "") });
    if (String(url).startsWith("http://dualpay.test")) return Response.json(invoice, { status: 201 });
    return Response.json({ data: { order: { note: null } } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const postOrder = (body: string, hmac: string) =>
  app.request("/webhooks/shopify", {
    method: "POST",
    body,
    headers: { "x-shopify-hmac-sha256": hmac, "x-shopify-shop-domain": SHOP, "x-shopify-topic": "orders/create" },
  });

describe("OAuth callback HMAC", () => {
  it("accepts a correctly signed query and rejects a tampered one", () => {
    const params = new URLSearchParams({ code: "c", shop: SHOP, state: "s", timestamp: "1" });
    const message = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
    params.set("hmac", createHmac("sha256", SECRET).update(message).digest("hex"));
    expect(verifyOAuthHmac(params, SECRET)).toBe(true);
    params.set("shop", "evil.myshopify.com");
    expect(verifyOAuthHmac(params, SECRET)).toBe(false);
  });

  it("rejects an install request for a non-Shopify host", async () => {
    expect((await app.request("/auth?shop=evil.com")).status).toBe(400);
    const res = await app.request(`/auth?shop=${SHOP}`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain(`https://${SHOP}/admin/oauth/authorize`);
  });
});

describe("orders/create webhook", () => {
  it("rejects a bad HMAC", async () => {
    const res = await postOrder(JSON.stringify(order), "bogus");
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("creates an invoice for an order using the DualPay method, once", async () => {
    const body = JSON.stringify(order);
    expect(await (await postOrder(body, shopifyHmac(body))).json()).toEqual({ result: "created" });
    const create = calls.find((c) => c.url === "http://dualpay.test/v1/invoices")!;
    expect(JSON.parse(create.body)).toMatchObject({ amount: "25.00", metadata: { shop: SHOP, order_id: "1001" } });
    expect(store.getOrder(SHOP, "1001")?.checkoutUrl).toBe(invoice.checkout_url);
    expect(calls.some((c) => c.body.includes("orderInvoiceSend"))).toBe(true);

    calls = [];
    expect(await (await postOrder(body, shopifyHmac(body))).json()).toEqual({ result: "ignored" });
    expect(calls).toHaveLength(0);
  });

  it("ignores orders paid with another method", async () => {
    const body = JSON.stringify({ ...order, id: 1002, payment_gateway_names: ["shopify_payments"] });
    expect(await (await postOrder(body, shopifyHmac(body))).json()).toEqual({ result: "ignored" });
    expect(calls).toHaveLength(0);
  });
});

describe("DualPay invoice.paid webhook", () => {
  const event = JSON.stringify({ id: "evt_1", type: "invoice.paid", created: 1, data: { invoice } });

  it("rejects a bad signature", async () => {
    const res = await app.request("/webhooks/dualpay", { method: "POST", body: event, headers: { "dualpay-signature": "t=1,v1=00" } });
    expect(res.status).toBe(401);
  });

  it("marks the Shopify order paid and notes the tx hash, once", async () => {
    store.saveOrder({
      shop: SHOP, orderId: "1001", orderGid: order.admin_graphql_api_id, orderName: "#1001",
      email: order.email, invoiceId: "inv_1", checkoutUrl: invoice.checkout_url, paid: false,
    });
    const send = () =>
      app.request("/webhooks/dualpay", { method: "POST", body: event, headers: { "dualpay-signature": dualpaySignature(event) } });
    expect(await (await send()).json()).toEqual({ result: "marked_paid" });
    expect(calls.some((c) => c.body.includes("orderMarkAsPaid") && c.body.includes("gid://shopify/Order/1001"))).toBe(true);
    expect(calls.some((c) => c.body.includes("orderUpdate") && c.body.includes("0xabc"))).toBe(true);
    expect(await (await send()).json()).toEqual({ result: "ignored" });
  });
});

describe("pay-link API for the UI extension", () => {
  const token = (claims: Record<string, unknown>, secret = SECRET) => {
    const head = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}`;
    return `${head}.${createHmac("sha256", secret).update(head).digest("base64url")}`;
  };
  const claims = { aud: "client-id", dest: `https://${SHOP}`, exp: Math.floor(Date.now() / 1000) + 300 };

  it("verifies session tokens", () => {
    expect(verifySessionToken(token(claims), "client-id", SECRET)).toBe(SHOP);
    expect(verifySessionToken(token(claims, "wrong"), "client-id", SECRET)).toBeNull();
    expect(verifySessionToken(token({ ...claims, aud: "other" }), "client-id", SECRET)).toBeNull();
    expect(verifySessionToken(token({ ...claims, exp: 1 }), "client-id", SECRET)).toBeNull();
  });

  it("returns the link only with a valid token", async () => {
    const url = "/api/pay-link?order_id=gid://shopify/OrderIdentity/1001";
    expect((await app.request(url)).status).toBe(401);
    const res = await app.request(url, { headers: { authorization: `Bearer ${token(claims)}` } });
    expect(await res.json()).toMatchObject({ found: true, checkout_url: invoice.checkout_url });
  });
});
