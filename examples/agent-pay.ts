/**
 * An agent with its own key pays a DualPay invoice over HTTP 402.
 *
 *   AGENT_PRIVATE_KEY=0x... pnpm --filter @dualpay/examples agent-pay <pay_url>
 *
 * Optional: AGENT_WALLET_ADDRESS=0x... to pay from an AgentWallet contract, so the
 * owner's on-chain spending limits apply. The agent key needs no gas either way.
 */
import { DualPayError, getPaymentRequirements, getSpendingStatus, payInvoice } from "@dualpay/sdk";
import { privateKeyToAccount } from "viem/accounts";

const payUrl = process.argv[2];
const key = process.env.AGENT_PRIVATE_KEY as `0x${string}` | undefined;
const agentWallet = process.env.AGENT_WALLET_ADDRESS as `0x${string}` | undefined;
if (!payUrl || !key) {
  console.error("usage: AGENT_PRIVATE_KEY=0x... agent-pay <pay_url>");
  process.exit(1);
}
const account = privateKeyToAccount(key);
console.log(`agent key:   ${account.address}`);
if (agentWallet) console.log(`paying from: AgentWallet ${agentWallet}`);

// 1. Discover: a plain GET returns 402 with the payment requirements.
console.log(`\nGET ${payUrl}`);
const discovery = await getPaymentRequirements(payUrl);
if ("receipt" in discovery) {
  console.log("-> 200: already paid\n", discovery.receipt);
  process.exit(0);
}
const offer = discovery.required.accepts[0];
console.log(`-> 402 Payment Required (x402 v${discovery.required.x402Version})`);
console.log(`   ${discovery.required.resource.description}`);
console.log(`   amount:  ${(Number(offer.amount) / 1e6).toFixed(2)} tUSD8 on ${offer.network}`);
console.log(`   pay to:  merchant ${offer.extra.invoice.merchant} via router ${offer.extra.router}`);
console.log(`   expires: ${new Date(offer.extra.expiresAt * 1000).toISOString()}`);
console.log(`   schemes: ${discovery.required.accepts.map((a) => a.scheme).join(", ")}`);

if (agentWallet) {
  const status = await getSpendingStatus(agentWallet, {
    rpcUrl: process.env.AEVUM_RPC_URL,
    merchant: offer.extra.invoice.merchant,
  });
  console.log(
    `\nwallet policy: cap ${status.per_payment_cap}/payment, ${status.remaining_daily} of ${status.daily_limit} left today, merchant allowed: ${status.merchant_allowed}`,
  );
}

// 2. Pay: sign, retry with the PAYMENT-SIGNATURE header, get the receipt.
console.log("\nsigning payment and retrying with PAYMENT-SIGNATURE…");
try {
  const { receipt, settlement } = await payInvoice(payUrl, { account, agentWallet });
  console.log("-> 200 OK\n");
  console.log("receipt:", receipt);
  console.log("settlement:", settlement);
} catch (err) {
  if (err instanceof DualPayError) {
    console.error(`-> ${err.status} ${err.code}: ${err.message}`);
    if (err.details.policy_error) console.error(`   blocked on-chain by wallet policy: ${err.details.policy_error}`);
    process.exit(2);
  }
  throw err;
}
