// Screenshots of the real DualPay dashboard (dev server on :3000) with every API call answered by mock data.
import { chromium } from "playwright-core";
import fs from "node:fs";
const BASE = "http://localhost:3000";
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const OUT = new URL("./shots/", import.meta.url).pathname;
const now = Date.now(), ago = (m) => new Date(now - m * 60000).toISOString(), ahead = (m) => new Date(now + m * 60000).toISOString();
const PAYOUT = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const me = { id: "mer_northwind", name: "Northwind Coffee", payout_address: PAYOUT, router: "0x923bc868c4F0b365dc9621F2FD7f232fe17106e2",
  token: "0x456569838f1d43009A91ebA4263147Afd7233483", agent_wallet_factory: "0xfDA9458b5019BC80B43399fD36FCf318ec86c751", relayer: "0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199" };
let refunded = false;
const hex = (s, n = 64) => "0x" + [...Array(n)].map((_, i) => "0123456789abcdef"[(s.charCodeAt(i % s.length) * (i + 7)) % 16]).join("");
const inv = (id, description, amount, status, minsAgo, payer) => ({
  id, object: "invoice", status, amount, amount_base_units: String(Math.round(+amount * 1e6)), currency: "tUSD8", description,
  metadata: {}, merchant: { name: me.name, address: PAYOUT }, return_url: null, created_at: ago(minsAgo), expires_at: ago(minsAgo - 30),
  checkout_url: `https://dualpay.app/pay/${id}`, pay_url: `https://dualpay.app/v1/invoices/${id}/pay`,
  payment: payer ? { payer, tx_hash: hex(id), paid_at: ago(minsAgo - 1), explorer_url: "" } : null,
  refunded_amount: "0.00", chain: { chain_id: 44005, router: me.router, token: me.token, invoice: { id: hex(id + "c"), merchant: PAYOUT, amount: "0", expiry: 0 }, voucher: "0x" },
});
const list = () => {
  const woo = inv("inv_7c1e4b", "WooCommerce order #1042", "25.00", "paid", 26, "0x90F79bf6EB2c4f870365E785982E1f101E93b906");
  woo.payment.tx_hash = "0x9f2c41d7b0e35a8c6f12d94e7a0b3c58e1f6d2a94b07c3e85f1a62d9c0b4e41a";
  if (refunded) { woo.status = "refunded"; woo.refunded_amount = "25.00"; }
  return [
    inv("inv_a91f30", "Sample pack · ordered by an AI agent", "3.00", "paid", 4, "0x7a2D5e9C1b3F8e04A6d2c7B9E1f0a3D5b8c4c19E"),
    inv("inv_d40a92", "Shopify order #2087", "48.00", "paid", 13, "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"),
    woo,
    inv("inv_5be712", "Wholesale beans · API order", "12.50", "paid", 58, "0x7a2D5e9C1b3F8e04A6d2c7B9E1f0a3D5b8c4c19E"),
    { ...inv("inv_0e33c8", "Gift card · payment link", "9.00", "pending", 71, null), expires_at: ahead(20) },
    inv("inv_9c2f01", "WooCommerce order #1039", "31.00", "paid", 140, "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc"),
    inv("inv_3d81aa", "Shopify order #2081", "64.00", "paid", 220, "0x976EA74026E726554dB657fA54763abd0C3a0aa9"),
    inv("inv_e5a7c2", "Office coffee · ordered by an AI agent", "4.50", "paid", 310, "0x7a2D5e9C1b3F8e04A6d2c7B9E1f0a3D5b8c4c19E"),
    inv("inv_118b9f", "WooCommerce order #1033", "18.00", "expired", 600, null),
    inv("inv_6f0d4e", "Shopify order #2074", "36.00", "paid", 900, "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955"),
  ];
};
const overview = () => ({ currency: "tUSD8", received: "4812.50", refunded: refunded ? "25.00" : "0.00", net: refunded ? "4787.50" : "4812.50",
  pending_amount: "9.00", counts: { invoices: 214, paid: 186, pending: 3, expired: 25, refunded: refunded ? 1 : 0 }, active_api_keys: 1, webhook_url_set: true });
const refunds = { payout_address: PAYOUT, enabled: true, is_operator: true, allowance: "500.00", operator: me.relayer, router: me.router, token: me.token, chain_id: 44005, permit_nonce: "0", operator_nonce: "0" };

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1290, height: 625 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await ctx.addInitScript(() => { const st = () => { const e = document.createElement("style"); e.textContent = "nextjs-portal{display:none!important}"; document.documentElement.appendChild(e); }; document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", st) : st(); });
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
await page.route(/\/(api\/dashboard|v1\/invoices|api\/agent-wallets)/, (route) => {
  const u = new URL(route.request().url()), p = u.pathname, m = route.request().method();
  if (route.request().resourceType() === "document") return route.continue();
  if (p === "/api/dashboard/me") return json(route, me);
  if (p === "/api/dashboard/overview") return json(route, overview());
  if (p === "/api/dashboard/refunds") return json(route, refunds);
  if (p === "/v1/invoices" && m === "GET") { const l = list(); const n = +(u.searchParams.get("limit") || 25); return json(route, { object: "list", data: l.slice(0, n), has_more: false }); }
  const one = p.match(/^\/v1\/invoices\/([^/]+)$/); if (one) return json(route, list().find((i) => i.id === one[1]));
  if (/\/refund$/.test(p)) { refunded = true; return json(route, { ok: true }); }
  return json(route, { data: [] });
});
const shot = async (name, full = false) => { await page.waitForTimeout(900); await page.screenshot({ path: OUT + name + ".png", fullPage: full }); };
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; };
const boxes = {};

await page.goto(BASE + "/signup"); await page.waitForLoadState("networkidle"); await shot("signup"); boxes.passkey = await box('button:has-text("Create a passkey")');
await page.goto(BASE + "/dashboard"); await page.getByText("Recent invoices").waitFor(); await page.waitForLoadState("networkidle"); await shot("overview"); await shot("overview-full", true);
await page.goto(BASE + "/dashboard/payments"); await page.getByText("WooCommerce order #1042").waitFor(); await shot("payments");
boxes.wooRow = await box('a[href="/dashboard/invoices/inv_7c1e4b"]');
for (const id of ["inv_a91f30","inv_d40a92","inv_7c1e4b","inv_5be712","inv_0e33c8"]) boxes[id] = await box(`tr:has(a[href="/dashboard/invoices/${id}"])`);
await page.goto(BASE + "/dashboard/invoices/inv_7c1e4b"); await page.getByRole("button", { name: "Refund" }).waitFor(); await shot("invoice-full", true);
boxes.refundBtn = await box('button:has-text("Refund")');
await page.getByRole("button", { name: "Refund" }).click(); await page.waitForTimeout(5000); await shot("invoice-refunded-full", true);

boxes.pageH = await page.evaluate(() => document.documentElement.scrollHeight);
await page.goto(BASE + "/dashboard/payments"); await page.getByText("WooCommerce order #1042").waitFor(); await shot("payments-refunded");
fs.writeFileSync(OUT + "boxes.json", JSON.stringify(boxes, null, 2));
console.log(boxes);
await browser.close();
