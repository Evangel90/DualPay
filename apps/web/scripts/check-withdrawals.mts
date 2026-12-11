// End-to-end check of gasless withdrawals against a running DualPay and chain.
//   AMOUNT=0.30 pnpm --filter @dualpay/web exec tsx scripts/check-withdrawals.mts
// Needs: the app on APP_URL, the relayer funded with gas, and PAYER_PRIVATE_KEY holding at least AMOUNT tUSD8.
// A merchant whose payout wallet has no gas is paid AMOUNT, then withdraws all of it back to the payer by signature.
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { createPublicClient, http, parseUnits, toHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const RPC = process.env.AEVUM_RPC_URL ?? "http://127.0.0.1:8545";
const AMOUNT = process.env.AMOUNT ?? "0.30";
const payer = privateKeyToAccount((process.env.PAYER_PRIVATE_KEY ?? "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d") as Hex);
const merchantWallet = privateKeyToAccount(generatePrivateKey());

const { aevum, erc20Abi, receiveWithAuthorizationTypes, transferWithAuthorizationTypes, tokenDomain } = await import("../src/lib/chain");
const pub = createPublicClient({ chain: { ...aevum, rpcUrls: { default: { http: [RPC] } } }, transport: http(RPC) });

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

const { db, schema } = await import("../src/db/client");
const { createApiKey } = await import("../src/server/auth");
const merchantId = `mer_check_${randomBytes(6).toString("hex")}`;
await db.insert(schema.merchants).values({
  id: merchantId,
  name: "Withdrawal check",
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
      ...(p === "/v1/invoices" ? { "idempotency-key": randomBytes(8).toString("hex") } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}
const balanceOf = (a: Hex) => pub.readContract({ address: tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [a] });
let tokenAddress: Hex;

// 1. The merchant is paid AMOUNT with one relayed signature from the payer.
type Inv = { id: string; chain: { router: Hex; token: Hex; invoice: { amount: string; expiry: number } } };
const { json: inv } = await call<Inv>("/v1/invoices", { amount: AMOUNT, description: "withdrawal check" });
tokenAddress = inv.chain.token;
const payerBefore = await balanceOf(payer.address);
const { json: relay } = await call<{ nonce: Hex }>(`/api/checkout/${inv.id}/relay`);
const validBefore = BigInt(inv.chain.invoice.expiry);
const paySig = await payer.signTypedData({
  domain: tokenDomain(tokenAddress),
  types: receiveWithAuthorizationTypes,
  primaryType: "ReceiveWithAuthorization",
  message: { from: payer.address, to: inv.chain.router, value: BigInt(inv.chain.invoice.amount), validAfter: 0n, validBefore, nonce: relay.nonce },
});
const paid = await call<{ tx_hash?: string }>(`/api/checkout/${inv.id}/relay`, {
  from: payer.address,
  valid_after: "0",
  valid_before: validBefore.toString(),
  signature: paySig,
});
check("merchant paid", paid.status === 200, paid.json.tx_hash);
const full = parseUnits(AMOUNT, 6);
for (let i = 0; i < 30 && (await balanceOf(merchantWallet.address)) < full; i++) await new Promise((r) => setTimeout(r, 1000));

// 2. The dashboard shows the balance.
let { json: ov } = await call<{ balance: string; withdrawals: unknown[] }>("/api/dashboard/withdrawals", undefined, "session");
check("balance shown", Number(ov.balance) === Number(AMOUNT), `${ov.balance} tUSD8`);

// 3. Withdrawals signed by the payout wallet; the relayer submits them.
async function sign(to: Hex, value: bigint) {
  const nonce = toHex(randomBytes(32));
  const before = BigInt(Math.floor(Date.now() / 1000) + 1800);
  const signature = await merchantWallet.signTypedData({
    domain: tokenDomain(tokenAddress),
    types: transferWithAuthorizationTypes,
    primaryType: "TransferWithAuthorization",
    message: { from: merchantWallet.address, to, value, validAfter: 0n, validBefore: before, nonce },
  });
  return { valid_after: "0", valid_before: before.toString(), nonce, signature };
}
const part = full / 3n;
const partStr = (Number(part) / 1e6).toFixed(6);
const sig1 = await sign(payer.address, part);
const w1 = await call<{ status?: string; error?: { code: string } }>("/api/dashboard/withdrawals", { to: payer.address, amount: partStr, ...sig1 }, "session");
check("withdrawal by signature", w1.status === 201 && w1.json.status === "confirmed", w1.json.status ?? w1.json.error?.code);
check("payout wallet paid no gas", (await pub.getBalance({ address: merchantWallet.address })) === 0n);

const replay = await call<{ error: { code: string } }>("/api/dashboard/withdrawals", { to: payer.address, amount: partStr, ...sig1 }, "session");
check("replayed signature rejected", replay.status === 400 && replay.json.error.code === "signature_rejected");

const stranger = privateKeyToAccount(generatePrivateKey()).address;
const sig2 = await sign(payer.address, part);
const redirected = await call<{ error: { code: string } }>("/api/dashboard/withdrawals", { to: stranger, amount: partStr, ...sig2 }, "session");
check("recipient changed after signing rejected", redirected.status === 400 && redirected.json.error.code === "signature_rejected");

const tooMuch = await call<{ error: { code: string } }>("/api/dashboard/withdrawals", { to: payer.address, amount: "1000", ...(await sign(payer.address, 1_000_000_000n)) }, "session");
check("more than the balance refused", tooMuch.status === 409 && tooMuch.json.error.code === "insufficient_balance");

const toSelf = await call<{ error: { code: string } }>("/api/dashboard/withdrawals", { to: merchantWallet.address, amount: partStr, ...(await sign(merchantWallet.address, part)) }, "session");
check("sending to the payout wallet itself refused", toSelf.status === 400);

// 4. Withdraw the exact remainder.
const rest = await balanceOf(merchantWallet.address);
const w2 = await call<{ status?: string }>("/api/dashboard/withdrawals", { to: payer.address, amount: (Number(rest) / 1e6).toFixed(6), ...(await sign(payer.address, rest)) }, "session");
check("withdraw the rest", w2.status === 201 && w2.json.status === "confirmed");
check("payout wallet empty", (await balanceOf(merchantWallet.address)) === 0n);
check("payer got everything back", (await balanceOf(payer.address)) === payerBefore);
({ json: ov } = await call("/api/dashboard/withdrawals", undefined, "session"));
check("history lists both withdrawals", ov.withdrawals.length === 2);
check("payout wallet still has no gas", (await pub.getBalance({ address: merchantWallet.address })) === 0n);

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
