import { randomBytes } from "node:crypto";
import { verifyWebhook, type WebhookEvent } from "@dualpay/sdk";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { config } from "./config.js";
import { SHOP_PATTERN, verifyOAuthHmac, verifySessionToken, verifyShopifyWebhook } from "./crypto.js";
import { handleInvoiceExpired, handleInvoicePaid, handleOrderCreated, type ShopifyOrder } from "./orders.js";
import { exchangeCode, subscribeToOrders } from "./shopify.js";
import { store } from "./store.js";

export const app = new Hono();

const page = (title: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font-family:system-ui;max-width:34rem;margin:4rem auto;padding:0 1rem;line-height:1.5">${body}</body>`;
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// --------------------------------------------------------------- OAuth

/** Step 1: /auth?shop=example.myshopify.com redirects the merchant to Shopify's consent screen. */
app.get("/auth", (c) => {
  const shop = c.req.query("shop") ?? "";
  if (!SHOP_PATTERN.test(shop)) return c.text("Pass ?shop=<store>.myshopify.com", 400);
  const state = randomBytes(16).toString("hex");
  setCookie(c, "dualpay_oauth_state", state, { httpOnly: true, secure: true, sameSite: "Lax", maxAge: 600, path: "/" });
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("scope", config.scopes);
  url.searchParams.set("redirect_uri", `${config.appUrl}/auth/callback`);
  url.searchParams.set("state", state);
  return c.redirect(url.toString());
});

/** Step 2: Shopify redirects back with a code, which is exchanged for an offline access token. */
app.get("/auth/callback", async (c) => {
  const query = new URL(c.req.url).searchParams;
  const shop = query.get("shop") ?? "";
  const code = query.get("code");
  const state = query.get("state");
  if (!SHOP_PATTERN.test(shop) || !code) return c.text("Invalid callback", 400);
  if (!state || state !== getCookie(c, "dualpay_oauth_state")) return c.text("State mismatch", 400);
  if (!verifyOAuthHmac(query, config.clientSecret)) return c.text("HMAC verification failed", 400);

  await exchangeCode(shop, code);
  await subscribeToOrders(shop);
  return c.html(
    page(
      "DualPay installed",
      `<h1>DualPay is installed</h1>
       <p>One step left in your Shopify admin: <b>Settings → Payments → Manual payment methods → Create custom payment method</b>.</p>
       <ul>
         <li>Name: <code>${escapeHtml(config.paymentMethodName)}</code> (must match exactly)</li>
         <li>Payment instructions: <code>Use the pay link on this page or in your email. Lost it? ${config.appUrl}/find?shop=${shop}</code></li>
       </ul>
       <p>Orders placed with that method get a DualPay invoice; when it is paid in tUSD8 the order is marked as paid.</p>`,
    ),
  );
});

// ------------------------------------------------------------ webhooks

/** Shopify orders/create. Verified with the HMAC of the raw body. */
app.post("/webhooks/shopify", async (c) => {
  const raw = await c.req.text();
  if (!verifyShopifyWebhook(raw, c.req.header("x-shopify-hmac-sha256"), config.clientSecret)) {
    return c.text("invalid signature", 401);
  }
  const shop = c.req.header("x-shopify-shop-domain") ?? "";
  if (!SHOP_PATTERN.test(shop) || c.req.header("x-shopify-topic") !== "orders/create") return c.json({ ignored: true });
  // A thrown error returns 500, so Shopify retries the delivery; duplicates are ignored.
  const result = await handleOrderCreated(shop, JSON.parse(raw) as ShopifyOrder);
  return c.json({ result });
});

/** DualPay invoice events. Verified with the DualPay-Signature header. */
app.post("/webhooks/dualpay", async (c) => {
  const raw = await c.req.text();
  let event: WebhookEvent;
  try {
    event = verifyWebhook(raw, c.req.header("dualpay-signature"), config.dualpayWebhookSecret);
  } catch {
    return c.text("invalid signature", 401);
  }
  if (event.type === "invoice.paid") return c.json({ result: await handleInvoicePaid(event.data.invoice) });
  if (event.type === "invoice.expired") await handleInvoiceExpired(event.data.invoice);
  return c.json({ received: true });
});

// ------------------------------------------------- pay link for customers

/**
 * Called by the thank-you / order status UI extension. Authenticated with the extension's
 * session token, which proves the request comes from this app's extension on that shop.
 */
app.use("/api/pay-link", cors({ origin: "*", allowHeaders: ["authorization"] }));
app.get("/api/pay-link", (c) => {
  const token = (c.req.header("authorization") ?? "").replace(/^Bearer /, "");
  const shop = verifySessionToken(token, config.clientId, config.clientSecret);
  if (!shop) return c.json({ error: "invalid session token" }, 401);
  // Accepts gid://shopify/Order/123, gid://shopify/OrderIdentity/123 or a bare id.
  const orderId = (c.req.query("order_id") ?? "").match(/(\d+)$/)?.[1];
  const link = orderId ? store.getOrder(shop, orderId) : undefined;
  if (!link) return c.json({ found: false });
  return c.json({ found: true, paid: link.paid, checkout_url: link.checkoutUrl });
});

/** Fallback when the extension is not installed: the customer looks the link up themselves. */
app.get("/find", (c) => {
  const shop = c.req.query("shop") ?? "";
  const order = c.req.query("order");
  const email = c.req.query("email");
  if (!SHOP_PATTERN.test(shop)) return c.text("Unknown shop", 400);
  if (order && email) {
    const link = store.findOrderByName(shop, order, email);
    if (link) return c.redirect(link.checkoutUrl);
  }
  return c.html(
    page(
      "Find your payment link",
      `<h1>Pay with tUSD8</h1>
       ${order ? "<p style='color:#b3261e'>No unpaid DualPay order matches those details.</p>" : ""}
       <form>
         <input type="hidden" name="shop" value="${escapeHtml(shop)}">
         <p><label>Order number<br><input name="order" required placeholder="#1001"></label></p>
         <p><label>Email used at checkout<br><input name="email" type="email" required></label></p>
         <button>Go to payment</button>
       </form>`,
    ),
  );
});

app.get("/", (c) => c.text("DualPay for Shopify. Install with /auth?shop=<store>.myshopify.com"));
