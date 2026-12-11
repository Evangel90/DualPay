// Screenshots of the real DualPay app (dev server on :3000) for the v2 demo video.
// Every API call is answered with mock data, the Aevum RPC is answered locally, and a mock
// injected wallet stands in for MetaMask, so the real pages render their connected states.
import { chromium } from "playwright-core";
import { encodeFunctionResult, parseAbi, toFunctionSelector } from "viem";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3000";
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const OUT = new URL("./shots2/", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const now = Date.now(), ago = (m) => new Date(now - m * 60000).toISOString(), ahead = (m) => new Date(now + m * 60000).toISOString();
const PAYOUT = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const OWNER = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";
const AGENT_KEY = "0x5dca1c3f0a2b6e48c1d7e9b23a04f7c16e8b9d21";
const WALLET = "0x7a2d5e9c1b3f8e04a6d2c7b9e1f0a3d5b8c4c19e";
const COMPUTE = "0x2b5ad5c4795c026514f8317c7a215e218dccd6cf";
const me = { id: "mer_northwind", name: "Northwind Coffee", payout_address: PAYOUT, router: "0x923bc868c4F0b365dc9621F2FD7f232fe17106e2",
  token: "0x456569838f1d43009A91ebA4263147Afd7233483", agent_wallet_factory: "0xfDA9458b5019BC80B43399fD36FCf318ec86c751", relayer: "0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199" };
const hex = (s, n = 64) => "0x" + [...Array(n)].map((_, i) => "0123456789abcdef"[(s.charCodeAt(i % s.length) * (i + 7)) % 16]).join("");
const inv = (id, description, amount, status, minsAgo, payer) => ({
  id, object: "invoice", status, amount, amount_base_units: String(Math.round(+amount * 1e6)), currency: "tUSD8", description,
  metadata: {}, merchant: { name: me.name, address: PAYOUT }, return_url: null, created_at: ago(minsAgo), expires_at: ago(minsAgo - 30),
  checkout_url: `https://dualpay.up.railway.app/pay/${id}`, pay_url: `https://dualpay.up.railway.app/v1/invoices/${id}/pay`,
  payment: payer ? { payer, tx_hash: hex(id), paid_at: ago(minsAgo - 1), explorer_url: `https://explorer-test.qday.info/tx/${hex(id)}` } : null,
  refunded_amount: "0.00", chain: { chain_id: 44005, router: me.router, token: me.token, invoice: { id: hex(id + "c"), merchant: PAYOUT, amount: String(Math.round(+amount * 1e6)), expiry: Math.floor(now / 1000) + 900 }, voucher: "0x" + "ab".repeat(65) },
});
const list = () => [
  inv("inv_a91f30", "Sample pack · ordered by an AI agent", "3.00", "paid", 4, WALLET),
  inv("inv_d40a92", "Shopify order #2087", "48.00", "paid", 13, "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"),
  inv("inv_7c1e4b", "WooCommerce order #1042", "25.00", "paid", 26, "0x90F79bf6EB2c4f870365E785982E1f101E93b906"),
  inv("inv_5be712", "Wholesale beans · API order", "12.50", "paid", 58, WALLET),
  { ...inv("inv_0e33c8", "Gift card · payment link", "9.00", "pending", 71, null), expires_at: ahead(20) },
  inv("inv_9c2f01", "WooCommerce order #1039", "31.00", "paid", 140, "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc"),
  inv("inv_3d81aa", "Shopify order #2081", "64.00", "paid", 220, "0x976EA74026E726554dB657fA54763abd0C3a0aa9"),
  inv("inv_e5a7c2", "Office coffee · ordered by an AI agent", "4.50", "paid", 310, WALLET),
];
const overview = { currency: "tUSD8", received: "4812.50", refunded: "0.00", net: "4812.50", pending_amount: "9.00",
  counts: { invoices: 214, paid: 186, pending: 3, expired: 25, refunded: 0 }, active_api_keys: 1, webhook_url_set: true };
const refunds = { payout_address: PAYOUT, enabled: true, is_operator: true, allowance: "500.00", operator: me.relayer, router: me.router, token: me.token, chain_id: 44005, permit_nonce: "0", operator_nonce: "0" };
let checkoutState = "pending";
const checkoutInv = () => {
  const i = inv("inv_7c1e4b", "WooCommerce order #1042", "25.00", "pending", 1, null);
  i.expires_at = ahead(14.9);
  if (checkoutState === "paid") { i.status = "paid"; i.payment = { payer: OWNER, tx_hash: "0x9f2c41d7b0e35a8c6f12d94e7a0b3c58e1f6d2a94b07c3e85f1a62d9c0b4e41a", paid_at: ago(0), explorer_url: "https://explorer-test.qday.info/tx/0x9f2c41d7b0e35a8c6f12d94e7a0b3c58e1f6d2a94b07c3e85f1a62d9c0b4e41a" }; }
  return i;
};

// ---- local answers for the Aevum RPC ----
const abi = parseAbi([
  "function walletsOf(address owner) view returns (address[])",
  "function agent() view returns (address)", "function owner() view returns (address)",
  "function perPaymentCap() view returns (uint128)", "function dailyLimit() view returns (uint128)",
  "function expiresAt() view returns (uint64)", "function revoked() view returns (bool)", "function isActive() view returns (bool)",
  "function allowedMerchants() view returns (address[])", "function spentLast24h() view returns (uint256)",
  "function remainingDaily() view returns (uint256)", "function balance() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
  "function decimals() view returns (uint8)", "function nonces(address) view returns (uint256)",
]);
const R = { walletsOf: [[WALLET]], agent: AGENT_KEY, owner: OWNER, perPaymentCap: 5_000_000n, dailyLimit: 20_000_000n,
  expiresAt: BigInt(Math.floor(new Date("2027-01-31").getTime() / 1000)), revoked: false, isActive: true,
  allowedMerchants: [[PAYOUT, COMPUTE]], spentLast24h: 7_500_000n, remainingDaily: 12_500_000n, balance: 42_500_000n,
  balanceOf: 120_000_000n, allowance: 0n, decimals: 6, nonces: 0n };
const bySel = Object.fromEntries(abi.filter((x) => x.type === "function").map((f) => [toFunctionSelector(f), f.name]));
const answer = (m) => {
  const { method, params, id } = m;
  let result = null;
  if (method === "eth_chainId") result = "0xabe5";
  else if (method === "net_version") result = "44005";
  else if (method === "eth_blockNumber") result = "0x" + (5412881).toString(16);
  else if (method === "eth_getBalance") result = "0x" + (25n * 10n ** 17n).toString(16);
  else if (method === "eth_call") {
    const name = bySel[params[0].data.slice(0, 10)];
    const v = R[name];
    result = name ? encodeFunctionResult({ abi, functionName: name, result: Array.isArray(v) && name !== "walletsOf" && name !== "allowedMerchants" ? v : Array.isArray(v) ? v[0] : v }) : "0x";
  } else if (method === "eth_getBlockByNumber") result = { number: "0x529811", timestamp: "0x" + Math.floor(now / 1000).toString(16), baseFeePerGas: "0x3b9aca00" };
  return { jsonrpc: "2.0", id, result };
};

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 });
await ctx.addInitScript(([owner]) => {
  const st = () => { const e = document.createElement("style"); e.textContent = "nextjs-portal{display:none!important}"; document.documentElement.appendChild(e); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", st) : st();
  // mock injected wallet on Aevum
  const listeners = {};
  window.ethereum = {
    isMetaMask: true,
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [owner];
      if (method === "eth_chainId") return "0xabe5";
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      if (method === "wallet_requestPermissions" || method === "wallet_getPermissions") return [{ parentCapability: "eth_accounts" }];
      const r = await fetch("https://rpc-test.qday.info/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      return (await r.json()).result;
    },
    on: (e, f) => ((listeners[e] ||= []).push(f)), removeListener: () => {},
  };
}, [OWNER]);
const page = await ctx.newPage();
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
await page.route(/rpc-test\.qday\.info/, (route) => {
  const body = JSON.parse(route.request().postData() || "{}");
  return json(route, Array.isArray(body) ? body.map(answer) : answer(body));
});
await page.route(/\/(api\/dashboard|v1\/invoices|api\/agent-wallets|api\/checkout|api\/api-keys|api\/webhooks)/, (route) => {
  const u = new URL(route.request().url()), p = u.pathname, m = route.request().method();
  if (route.request().resourceType() === "document") return route.continue();
  if (p === "/api/dashboard/me") return json(route, me);
  if (p === "/api/dashboard/overview") return json(route, overview);
  if (p === "/api/dashboard/refunds") return json(route, refunds);
  if (p === "/api/dashboard/api-keys") return json(route, { data: [
    { id: "key_1", label: "WooCommerce store", prefix: "dp_test_7Hk2", status: "active", created_at: ago(9000), last_used_at: ago(26), expires_at: null },
    { id: "key_2", label: "Procurement agent (MCP)", prefix: "dp_test_Qa9x", status: "active", created_at: ago(4000), last_used_at: ago(4), expires_at: null } ] });
  if (p === "/api/dashboard/webhooks") {
    const d = (id, type, invId, mins) => ({ id, type, invoice: invId, url: "https://northwind-coffee.shop/?wc-api=dualpay", status: "delivered", attempts: 1, last_status_code: 200, last_error: null, next_attempt_at: null, created_at: ago(mins), payload: JSON.stringify({ type, data: { id: invId } }) });
    return json(route, { url: "https://northwind-coffee.shop/?wc-api=dualpay", secret: "whsec_4f9c1e7a2b8d…", signature_header: "DualPay-Signature", endpoints: [],
      deliveries: [d("evt_1", "invoice.paid", "inv_a91f30", 4), d("evt_2", "invoice.paid", "inv_d40a92", 13), d("evt_3", "invoice.paid", "inv_7c1e4b", 26), d("evt_4", "invoice.created", "inv_7c1e4b", 27)] });
  }
  if (p.startsWith("/api/checkout/")) return json(route, checkoutInv());
  if (p.startsWith("/api/agent-wallets/")) return json(route, { data: list().filter((i) => i.payment?.payer === WALLET).map((i) => ({ invoice_id: i.id, merchant: PAYOUT, amount: i.amount, tx_hash: i.payment.tx_hash, paid_at: i.payment.paid_at })) });
  if (p === "/v1/invoices" && m === "GET") return json(route, { object: "list", data: list(), has_more: false });
  const one = p.match(/^\/v1\/invoices\/([^/]+)$/); if (one) return json(route, list().find((i) => i.id === one[1]));
  return json(route, { data: [] });
});

const shot = async (name, full = false) => { await page.waitForTimeout(1200); await page.screenshot({ path: OUT + name + ".png", fullPage: full }); console.log("shot", name); };
const boxes = {};
const box = async (name, sel) => { const b = await page.locator(sel).first().boundingBox().catch(() => null); if (b) boxes[name] = { x: b.x, y: b.y, w: b.width, h: b.height }; };
const go = async (path) => { await page.goto(BASE + path); await page.waitForLoadState("networkidle").catch(() => {}); };

const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);

if (want("landing")) { await go("/"); await shot("landing"); await shot("landing-full", true); boxes.landingH = await page.evaluate(() => document.documentElement.scrollHeight); }
if (want("docs")) { await go("/docs"); await shot("docs"); await go("/guides"); await shot("guides"); }
if (want("checkout")) {
  checkoutState = "pending";
  await go("/pay/inv_7c1e4b"); await page.getByText("25.00").first().waitFor(); await shot("checkout-connect");
  await box("ckConnect", 'button:has-text("Connect")');
  const c = page.locator('button:has-text("Connect")').first(); if (await c.count()) await c.click();
  await page.waitForTimeout(1500); await shot("checkout-pay");
  await box("ckPay", 'button:has-text("Pay")');
  checkoutState = "paid"; await page.waitForTimeout(4000); await shot("checkout-paid");
}
if (want("dash")) {
  await go("/dashboard"); await page.getByText("Recent invoices").waitFor().catch(() => {}); await shot("overview");
  await go("/dashboard/payments"); await page.getByText("WooCommerce order #1042").waitFor().catch(() => {}); await shot("payments");
  for (const id of ["inv_a91f30", "inv_d40a92", "inv_7c1e4b", "inv_5be712"]) await box(id, `tr:has(a[href="/dashboard/invoices/${id}"])`);
}
if (want("agent")) {
  await go("/dashboard/agent"); await page.waitForTimeout(800); await shot("agent-gate");
  await box("agentConnect", 'button:has-text("Connect")');
  const c = page.locator('button:has-text("Connect")').first(); if (await c.count()) await c.click();
  await page.waitForTimeout(3500); await shot("agent"); await shot("agent-full", true);
  boxes.agentH = await page.evaluate(() => document.documentElement.scrollHeight);
}
if (want("dev")) {
  await go("/dashboard/developers"); await shot("developers"); await shot("developers-full", true);
  await go("/dashboard/api-keys"); await shot("api-keys");
  await go("/dashboard/webhooks"); await shot("webhooks");
}
const prev = fs.existsSync(OUT + "boxes.json") ? JSON.parse(fs.readFileSync(OUT + "boxes.json", "utf8")) : {};
fs.writeFileSync(OUT + "boxes.json", JSON.stringify({ ...prev, ...boxes }, null, 2));
console.log(boxes);
await browser.close();
