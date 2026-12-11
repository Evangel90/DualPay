// End-to-end check of agent payments and webhooks against a running DualPay and chain.
//   pnpm --filter @dualpay/web exec tsx scripts/check-agents.mts
// Needs: the app on APP_URL (the local dev server, so it can reach the webhook receiver this script starts),
// the relayer funded with gas, and PAYER_PRIVATE_KEY holding ~0.3 tUSD8 plus a little gas (it creates and funds
// the agent wallet, which are the owner's own transactions). Everything spent comes back to the payer at the end.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import path from "node:path";
import { DualPayError, getPaymentRequirements, getSpendingStatus, payInvoice, verifyWebhook } from "../../../packages/sdk/src/index";
import { createPublicClient, createWalletClient, http, keccak256, parseEventLogs, parseUnits, toHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const RPC = process.env.AEVUM_RPC_URL ?? "http://127.0.0.1:8545";
const HOOK_PORT = Number(process.env.HOOK_PORT ?? 4011);
const payer = privateKeyToAccount(process.env.PAYER_PRIVATE_KEY as Hex);
// The merchant's payout wallet never holds gas. Its key is derived from the payer key, not random, so if a run stops
// before handing the takings back (the testnet stalls now and then), the next run recovers them.
const merchantWallet = privateKeyToAccount(keccak256(toHex(`${process.env.PAYER_PRIVATE_KEY}:check-agents-merchant`)));
const agentKey = privateKeyToAccount(generatePrivateKey()); // the agent's signing key, never holds gas or tokens
const factoryAddress = process.env.AGENT_WALLET_FACTORY_ADDRESS as Hex;

const chainLib = await import("../src/lib/chain");
const { aevum, erc20Abi, agentWalletAbi, agentWalletFactoryAbi, transferWithAuthorizationTypes, tokenDomain } = chainLib;
const chain = { ...aevum, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC) });
const owner = createWalletClient({ account: payer, chain, transport: http(RPC) });
const gasPrice = await pub.getGasPrice(); // exact price: the payer holds just enough gas for the agent wallet

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

// Webhook receiver: records events whose signature verifies.
const webhookSecret = `whsec_${randomBytes(16).toString("hex")}`;
const events: { type: string; invoice?: string }[] = [];
let badSignatures = 0;
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    try {
      const event = verifyWebhook(raw, req.headers["dualpay-signature"] as string, webhookSecret);
      events.push({ type: event.type, invoice: (event.data as { invoice?: { id: string } })?.invoice?.id });
      res.writeHead(200).end("ok");
    } catch {
      badSignatures++;
      res.writeHead(400).end("bad signature");
    }
  });
}).listen(HOOK_PORT);

const { db, schema } = await import("../src/db/client");
const { createApiKey } = await import("../src/server/auth");
const merchantId = `mer_check_${randomBytes(6).toString("hex")}`;
await db.insert(schema.merchants).values({
  id: merchantId,
  name: "Agent check",
  payoutAddress: merchantWallet.address,
  webhookSecret,
  webhookUrl: `http://localhost:${HOOK_PORT}/hook`,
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
type Inv = { id: string; pay_url: string; status: string; chain: { token: Hex } };
const invoice = async (amount: string) => (await call<Inv>("/v1/invoices", { amount, description: `agent check ${amount}` })).json;
const until = async (cond: () => Promise<boolean>, seconds = 90) => {
  for (let i = 0; i < seconds; i++) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
};
const usd = (v: string) => parseUnits(v, 6);
const tokenAtStart = (await invoice("0.01")).chain.token;
const leftover = await returnTakings(tokenAtStart);
if (leftover.takings > 0n) console.log(`recovered ${Number(leftover.takings) / 1e6} tUSD8 left by an earlier run (${leftover.back?.status})`);
const payerStart = await pub.readContract({ address: tokenAtStart, abi: erc20Abi, functionName: "balanceOf", args: [payer.address] });

let wallet: Hex | undefined;
let token: Hex | undefined;
try {
// 1. An agent with its own key pays over x402: GET -> 402, sign, retry -> 200 with a receipt.
const a = await invoice("0.05");
token = a.chain.token;
const balanceOf = (who: Hex) => pub.readContract({ address: token!, abi: erc20Abi, functionName: "balanceOf", args: [who] });
const discovery = await getPaymentRequirements(a.pay_url);
check("pay URL answers 402 with requirements", "required" in discovery && discovery.required.accepts.length > 0);
const direct = await payInvoice(a.pay_url, { account: payer }).catch((e: Error) => e);
check("agent key pays over x402", !(direct instanceof Error) && direct.paidNow, direct instanceof Error ? direct.message : direct.settlement?.transaction);
const again = await getPaymentRequirements(a.pay_url);
check("pay URL answers 200 with the receipt once paid", "receipt" in again);

// 2. An agent wallet: the owner sets a 0.10 cap per payment, 0.15 a day, and only this merchant.
const createHash_ = await owner.writeContract({
  address: factoryAddress,
  abi: agentWalletFactoryAbi,
  functionName: "createWallet",
  gasPrice,
  args: [agentKey.address, usd("0.10"), usd("0.15"), BigInt(Math.floor(Date.now() / 1000) + 86_400), [merchantWallet.address]],
});
const createReceipt = await pub.waitForTransactionReceipt({ hash: createHash_ });
const created = parseEventLogs({ abi: agentWalletFactoryAbi, logs: createReceipt.logs, eventName: "WalletCreated" })[0];
wallet = created?.args.wallet as Hex;
check("owner creates an agent wallet", Boolean(wallet), wallet);
const fundHash = await owner.writeContract({ address: token, abi: erc20Abi, functionName: "transfer", args: [wallet, usd("0.20")], gasPrice });
await pub.waitForTransactionReceipt({ hash: fundHash });
check("owner funds it with 0.20 tUSD8", (await balanceOf(wallet)) === usd("0.20"));

const status = await getSpendingStatus(wallet, { rpcUrl: RPC, merchant: merchantWallet.address });
check("spending status readable", status.merchant_allowed === true, `cap ${status.per_payment_cap}, daily ${status.daily_limit}`);

const b = await invoice("0.08");
const fromWallet = await payInvoice(b.pay_url, { account: agentKey, agentWallet: wallet }).catch((e: Error) => e);
check("agent pays 0.08 from the wallet (agent key has no gas)", !(fromWallet instanceof Error), fromWallet instanceof Error ? fromWallet.message : fromWallet.settlement?.transaction);
check("agent key still has no gas", (await pub.getBalance({ address: agentKey.address })) === 0n);

const overCap = await payInvoice((await invoice("0.12")).pay_url, { account: agentKey, agentWallet: wallet }).catch((e: unknown) => e);
check(
  "0.12 refused: over the per-payment cap",
  overCap instanceof DualPayError && Boolean(overCap.details.policy_error),
  overCap instanceof DualPayError ? `${overCap.code}: ${String(overCap.details.policy_error)}` : "paid",
);
const overDaily = await payInvoice((await invoice("0.08")).pay_url, { account: agentKey, agentWallet: wallet }).catch((e: unknown) => e);
check(
  "second 0.08 refused: over the daily limit",
  overDaily instanceof DualPayError && Boolean(overDaily.details.policy_error),
  overDaily instanceof DualPayError ? `${overDaily.code}: ${String(overDaily.details.policy_error)}` : "paid",
);

// 3. Webhooks for both payments, signed with the merchant's secret.
const gotBoth = await until(async () => [a.id, b.id].every((id) => events.some((e) => e.type === "invoice.paid" && e.invoice === id)), 120);
check("signed invoice.paid webhooks for both payments", gotBoth, `${events.length} event(s)`);
check("no webhook failed signature verification", badSignatures === 0);

} catch (err) {
  failures++;
  console.log(`FAIL stopped early: ${(err as { shortMessage?: string }).shortMessage ?? (err as Error).message}`);
} finally {
  await sweep().catch((err) => {
    failures++;
    console.log(`FAIL putting funds back: ${(err as Error).message}`);
  });
}

// 4. Put everything back, whatever happened above: the owner empties the agent wallet, and the merchant
// withdraws its takings to the payer (gasless). The merchant key exists only in this run, so this must not be skipped.
/** Sends whatever the merchant's payout wallet holds back to the payer, through the gasless withdrawal API. */
async function returnTakings(tokenAddress: Hex) {
  const takings = await pub.readContract({ address: tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [merchantWallet.address] });
  if (takings === 0n) return { takings, back: null };
  const nonce = toHex(randomBytes(32));
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + 1800);
  const signature = await merchantWallet.signTypedData({
    domain: tokenDomain(tokenAddress),
    types: transferWithAuthorizationTypes,
    primaryType: "TransferWithAuthorization",
    message: { from: merchantWallet.address, to: payer.address, value: takings, validAfter: 0n, validBefore, nonce },
  });
  const back = await call<{ status?: string }>(
    "/api/dashboard/withdrawals",
    { to: payer.address, amount: (Number(takings) / 1e6).toFixed(6), valid_after: "0", valid_before: validBefore.toString(), nonce, signature },
    "session",
  );
  return { takings, back };
}

async function sweep() {
  if (!token) return;
  const balanceOf = (who: Hex) => pub.readContract({ address: token!, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  if (wallet) {
    const rest = await balanceOf(wallet);
    if (rest > 0n) {
      await pub.waitForTransactionReceipt({
        hash: await owner.writeContract({ address: wallet, abi: agentWalletAbi, functionName: "withdraw", args: [payer.address, rest], gasPrice }),
      });
    }
    check("owner withdraws the rest of the agent wallet", (await balanceOf(wallet)) === 0n, `${Number(rest) / 1e6} tUSD8`);
  }
  await until(async () => (await balanceOf(merchantWallet.address)) > 0n, 30);
  const { takings, back } = await returnTakings(token);
  if (takings > 0n) {
    check("merchant withdraws its takings to the payer", back?.status === 201 && back.json.status === "confirmed", `${Number(takings) / 1e6} tUSD8`);
  }
  check("payer has all its tUSD8 back", (await balanceOf(payer.address)) === payerStart);
}

server.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
