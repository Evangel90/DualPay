import { createPublicClient, createWalletClient, http, nonceManager, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, invoiceTypes, routerDomain } from "@/lib/chain";
import { env } from "@/lib/env";

const cache = globalThis as unknown as {
  __dualpayPublic?: ReturnType<typeof makePublicClient>;
};

function makePublicClient() {
  return createPublicClient({ chain: aevum, transport: http(env.rpcUrl) });
}

export function publicClient() {
  cache.__dualpayPublic ??= makePublicClient();
  return cache.__dualpayPublic;
}

export function voucherAccount() {
  return privateKeyToAccount(env.voucherSignerKey);
}

/** Wallet that pays gas for relayed payments and operator refunds. Null if not configured. */
export function relayer() {
  const key = env.relayerKey;
  if (!key) return null;
  // The nonce manager keeps concurrent relayed transactions from colliding.
  const account = privateKeyToAccount(key, { nonceManager });
  return { account, wallet: createWalletClient({ account, chain: aevum, transport: http(env.rpcUrl) }) };
}

export interface ChainInvoice {
  id: Hex;
  merchant: `0x${string}`;
  amount: bigint;
  expiry: bigint;
}

/** Signs the EIP-712 voucher that DualPayRouter checks before settling an invoice. */
export function signVoucher(invoice: ChainInvoice): Promise<Hex> {
  return voucherAccount().signTypedData({
    domain: routerDomain(env.routerAddress),
    types: invoiceTypes,
    primaryType: "Invoice",
    message: invoice,
  });
}
