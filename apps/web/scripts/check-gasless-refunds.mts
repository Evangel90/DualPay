// End-to-end check of gasless refunds against a running DualPay and chain (a local Anvil fork works).
//   pnpm --filter @dualpay/web exec tsx scripts/check-gasless-refunds.mts
// Needs: the app on APP_URL, the relayer funded with gas, and PAYER_PRIVATE_KEY holding tUSD8 and gas.
// Creates a merchant whose payout wallet has no gas, has the payer pay an invoice, then enables refunds
// with two signatures from that wallet and refunds through the API. Exits non-zero on any failure.
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { createPublicClient, createWalletClient, http, parseAbi, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const RPC = process.env.AEVUM_RPC_URL ?? "http://127.0.0.1:8545";
const payer = privateKeyToAccount(
  (process.env.PAYER_PRIVATE_KEY ?? "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d") as Hex,
);
const merchantWallet = privateKeyToAccount(generatePrivateKey());

const { aevum, routerAbi, erc20Abi, permitTypes, refundOperatorTypes, routerDomain, tokenDomain } = await import("../src/lib/chain");
const chain = { ...aevum, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC) });
const payerWallet = createWalletClient({ account: payer, chain, transport: http(RPC) });

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

// A merchant and a dashboard session, created directly (no Privy sign-in needed for this check).
const { db, schema } = await import("../src/db/client");
const { createApiKey } = await import("../src/server/auth");
const merchantId = `mer_check_${randomBytes(6).toString("hex")}`;
await db.insert(schema.merchants).values({
  id: merchantId,
  name: "Gasless check",
  payoutAddress: merchantWallet.address,
  webhookSecret: `whsec_${randomBytes(16).toString("hex")}`,
});
const { key: apiKey } = await createApiKey(merchantId, "check");
const sessionToken = `sess_${randomBytes(32).toString("hex")}`;
await db.insert(schema.sessions).values({
  tokenHash: createHash("sha256").update(sessionToken).digest("hex"),
  merchantId,
  expiresAt: new Date(Date.now() + 3_600_000),
});

async function call<T = Record<string, unknown>>(p: string, body?: unknown, auth: "key" | "session" = "key") {
  const res = await fetch(APP + p, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      ...(auth === "key" ? { authorization: `Bearer ${apiKey}` } : { cookie: `dp_session=${sessionToken}` }),
      ...(body !== undefined && p.startsWith("/v1/invoices") && !p.includes("refund") ? { "idempotency-key": randomBytes(8).toString("hex") } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitStatus(id: string, want: string) {
  for (let i = 0; i < 60; i++) {
    const { json } = await call<{ status: string }>(`/v1/invoices/${id}`);
    if (json.status === want) return true;
    await sleep(1000);
  }
  return false;
}

// 1. The payer pays a 10 tUSD8 invoice on-chain (approve + pay).
type Inv = { id: string; chain: { router: Hex; token: Hex; voucher: Hex; invoice: { id: Hex; merchant: Hex; amount: string; expiry: number } } };
const { json: inv } = await call<Inv>("/v1/invoices", { amount: "10.00", description: "gasless check" });
const c = inv.chain;
await pub.waitForTransactionReceipt({
  hash: await payerWallet.writeContract({ address: c.token, abi: erc20Abi, functionName: "approve", args: [c.router, BigInt(c.invoice.amount)] }),
});
await pub.waitForTransactionReceipt({
  hash: await payerWallet.writeContract({
    address: c.router,
    abi: routerAbi,
    functionName: "pay",
    args: [{ ...c.invoice, amount: BigInt(c.invoice.amount), expiry: BigInt(c.invoice.expiry) }, c.voucher],
  }),
});
check("invoice paid", await waitStatus(inv.id, "paid"), inv.id);

// 2. Refunds are off at first.
type Status = { enabled: boolean; is_operator: boolean; allowance: string; operator: Hex; router: Hex; token: Hex; permit_nonce: string; operator_nonce: string };
let { json: st } = await call<Status>("/api/dashboard/refunds", undefined, "session");
check("refunds start disabled", st.enabled === false && st.is_operator === false);
const blocked = await call<{ error: { code: string } }>(`/v1/invoices/${inv.id}/refund`, { amount: "1.00" });
check("refund refused before setup", blocked.status === 409 && blocked.json.error.code === "refund_not_authorized");

// 3. The payout wallet signs a permit and a RefundOperator authorisation; DualPay's relayer submits them.
async function sign(allowance: bigint, withOperator: boolean, s: Status) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 1800);
  const permit_signature = await merchantWallet.signTypedData({
    domain: tokenDomain(s.token),
    types: permitTypes,
    primaryType: "Permit",
    message: { owner: merchantWallet.address, spender: s.router, value: allowance, nonce: BigInt(s.permit_nonce), deadline },
  });
  const operator_signature = withOperator
    ? await merchantWallet.signTypedData({
        domain: routerDomain(s.router),
        types: refundOperatorTypes,
        primaryType: "RefundOperator",
        message: { merchant: merchantWallet.address, operator: s.operator, allowed: true, nonce: BigInt(s.operator_nonce), deadline },
      })
    : undefined;
  return { deadline: Number(deadline), permit_signature, operator_signature };
}
const sigs = await sign(6_000_000n, true, st);
const enabled = await call<Status & { tx_hashes: Hex[] }>("/api/dashboard/refunds", { allowance: "6.00", ...sigs }, "session");
check("enable refunds by signature", enabled.status === 200 && enabled.json.enabled && enabled.json.allowance === "6.00", `${enabled.json.tx_hashes?.length} relayed txs`);
check("payout wallet never paid gas", (await pub.getBalance({ address: merchantWallet.address })) === 0n);

// 4. Replaying the same signatures is rejected (nonces moved on).
const replay = await call<{ error: { code: string } }>("/api/dashboard/refunds", { allowance: "6.00", ...sigs }, "session");
check("replayed signatures rejected", replay.status === 400 && replay.json.error.code === "signature_rejected");

// 5. Refund 4 through the API (what WooCommerce and Shopify call), then the limit stops the rest.
const r1 = await call(`/v1/invoices/${inv.id}/refund`, { amount: "4.00" });
check("partial refund accepted", r1.status === 202 || r1.status === 200, String(r1.status));
check("invoice partially refunded", await waitStatus(inv.id, "partially_refunded"));
const r2 = await call<{ error: { code: string } }>(`/v1/invoices/${inv.id}/refund`, { amount: "6.00" });
check("refund over the limit refused", r2.status === 409 && r2.json.error.code === "refund_not_authorized");

// 6. Raising the limit needs only a new permit (already an operator); then the rest refunds.
({ json: st } = await call<Status>("/api/dashboard/refunds", undefined, "session"));
check("status after first refund", st.enabled && st.is_operator && st.allowance === "2.00", `left ${st.allowance}`);
const raise = await call<Status>("/api/dashboard/refunds", { allowance: "50.00", ...(await sign(50_000_000n, false, st)) }, "session");
check("limit raised with one signature", raise.status === 200 && raise.json.allowance === "50.00");
const r3 = await call(`/v1/invoices/${inv.id}/refund`, {});
check("remaining refund accepted", r3.status === 202 || r3.status === 200, String(r3.status));
check("invoice fully refunded", await waitStatus(inv.id, "refunded"));
const payerBalance = await pub.readContract({ address: c.token, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [merchantWallet.address] });
check("payout wallet back to zero tUSD8", payerBalance === 0n);
check("payout wallet still has no gas", (await pub.getBalance({ address: merchantWallet.address })) === 0n);

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
