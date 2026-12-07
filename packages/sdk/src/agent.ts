import { createPublicClient, defineChain, http, parseAbi, type LocalAccount } from "viem";
import { DualPayError, toError } from "./errors.js";
import type { PaymentRequired, PaymentRequirement, Receipt } from "./types.js";

export const HEADER_PAYMENT_REQUIRED = "PAYMENT-REQUIRED";
export const HEADER_PAYMENT_SIGNATURE = "PAYMENT-SIGNATURE";
export const HEADER_PAYMENT_RESPONSE = "PAYMENT-RESPONSE";

export const SCHEME_AUTHORIZATION = "dualpay-authorization";
export const SCHEME_AGENT_WALLET = "dualpay-agent-wallet";

export const AEVUM_CHAIN_ID = 44005;
export const AEVUM_RPC_URL = "https://rpc-test.qday.info";

const decode = <T>(header: string): T => JSON.parse(Buffer.from(header, "base64").toString("utf8")) as T;
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");

export interface PayOptions {
  /** The agent's key. With `agentWallet` it only signs an intent; otherwise it is the payer. */
  account: LocalAccount;
  /**
   * Address of an AgentWallet contract to pay from. The contract enforces its owner's
   * spending policy on-chain. Omit to pay from the account's own tUSD8 balance.
   */
  agentWallet?: `0x${string}`;
  /** Refuse to pay more than this many tUSD8 base units (a client-side sanity check). */
  maxAmount?: bigint;
  fetch?: typeof fetch;
}

export interface PayResult {
  receipt: Receipt;
  /** Decoded PAYMENT-RESPONSE header, when the server sent one. */
  settlement: { success: boolean; transaction: string; network: string; payer?: string } | null;
  /** False when the invoice was already paid and no payment was made by this call. */
  paidNow: boolean;
}

/** GETs a pay URL without paying. Returns the receipt if already paid, else the 402 requirements. */
export async function getPaymentRequirements(
  payUrl: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ receipt: Receipt } | { required: PaymentRequired }> {
  const res = await fetchImpl(payUrl);
  if (res.ok) return { receipt: (await res.json()) as Receipt };
  if (res.status !== 402) throw await toError(res);
  const header = res.headers.get(HEADER_PAYMENT_REQUIRED);
  return { required: header ? decode<PaymentRequired>(header) : ((await res.json()) as PaymentRequired) };
}

/**
 * Pays a DualPay invoice over HTTP 402:
 *   1. GET the pay URL, receive 402 with x402 payment requirements.
 *   2. Sign a payment for the chosen scheme (no transaction, no gas).
 *   3. Retry with the PAYMENT-SIGNATURE header; the server settles on-chain and returns a receipt.
 */
export async function payInvoice(payUrl: string, options: PayOptions): Promise<PayResult> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const first = await getPaymentRequirements(payUrl, fetchImpl);
  if ("receipt" in first) return { receipt: first.receipt, settlement: null, paidNow: false };

  const scheme = options.agentWallet ? SCHEME_AGENT_WALLET : SCHEME_AUTHORIZATION;
  const accepted = first.required.accepts.find((a) => a.scheme === scheme);
  if (!accepted) throw new DualPayError(`Server does not accept scheme ${scheme}`, 402, "unsupported_scheme");
  if (options.maxAmount !== undefined && BigInt(accepted.amount) > options.maxAmount) {
    throw new DualPayError(
      `Invoice amount ${accepted.amount} exceeds maxAmount ${options.maxAmount}`,
      402,
      "amount_exceeds_max",
    );
  }

  const payload = options.agentWallet
    ? await signAgentWalletPayment(accepted, options.account, options.agentWallet)
    : await signAuthorizationPayment(accepted, options.account);

  const res = await fetchImpl(payUrl, {
    headers: {
      [HEADER_PAYMENT_SIGNATURE]: encode({
        x402Version: first.required.x402Version,
        resource: first.required.resource,
        accepted,
        payload,
      }),
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // A 402 carries `error` (text) and `error_code`; any other status uses the API's { error: { code, message } }.
    const nested = typeof body.error === "object" && body.error !== null ? (body.error as { code?: string; message?: string }) : null;
    throw new DualPayError(
      nested?.message ?? (typeof body.error === "string" ? body.error : `Payment failed with HTTP ${res.status}`),
      res.status,
      nested?.code ?? (body.error_code as string) ?? "payment_failed",
      body,
    );
  }
  const responseHeader = res.headers.get(HEADER_PAYMENT_RESPONSE);
  return {
    receipt: (await res.json()) as Receipt,
    settlement: responseHeader ? decode(responseHeader) : null,
    paidNow: true,
  };
}

/** EIP-3009 ReceiveWithAuthorization to the router, with the invoice digest as nonce. */
async function signAuthorizationPayment(accepted: PaymentRequirement, account: LocalAccount) {
  const { extra } = accepted;
  if (!extra.name || !extra.version || !extra.nonce) {
    throw new DualPayError("Payment requirements lack the token's EIP-712 domain or nonce", 402, "invalid_requirements");
  }
  const authorization = {
    from: account.address,
    to: accepted.payTo,
    value: accepted.amount,
    validAfter: "0",
    validBefore: String(extra.expiresAt),
    nonce: extra.nonce,
  };
  const signature = await account.signTypedData({
    domain: {
      name: extra.name,
      version: extra.version,
      chainId: Number(accepted.network.split(":")[1]),
      verifyingContract: accepted.asset,
    },
    types: {
      ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "ReceiveWithAuthorization",
    message: {
      from: authorization.from,
      to: authorization.to,
      value: BigInt(authorization.value),
      validAfter: 0n,
      validBefore: BigInt(authorization.validBefore),
      nonce: authorization.nonce,
    },
  });
  return { signature, authorization };
}

/** PayIntent for an AgentWallet: the agent key authorises this one invoice. */
async function signAgentWalletPayment(accepted: PaymentRequirement, account: LocalAccount, wallet: `0x${string}`) {
  const signature = await account.signTypedData({
    domain: {
      name: "DualPayAgentWallet",
      version: "1",
      chainId: Number(accepted.network.split(":")[1]),
      verifyingContract: wallet,
    },
    types: { PayIntent: [{ name: "invoiceDigest", type: "bytes32" }] },
    primaryType: "PayIntent",
    message: { invoiceDigest: accepted.extra.invoiceDigest },
  });
  return { wallet, signature };
}

// ------------------------------------------------------- spending status

const agentWalletAbi = parseAbi([
  "function owner() view returns (address)",
  "function agent() view returns (address)",
  "function perPaymentCap() view returns (uint128)",
  "function dailyLimit() view returns (uint128)",
  "function expiresAt() view returns (uint64)",
  "function revoked() view returns (bool)",
  "function isActive() view returns (bool)",
  "function isMerchantAllowed(address merchant) view returns (bool)",
  "function allowedMerchants() view returns (address[])",
  "function spentLast24h() view returns (uint256)",
  "function remainingDaily() view returns (uint256)",
  "function balance() view returns (uint256)",
]);

export interface SpendingStatus {
  wallet: `0x${string}`;
  owner: string;
  agent: string;
  active: boolean;
  revoked: boolean;
  expires_at: string;
  /** Decimal tUSD8 amounts. */
  balance: string;
  per_payment_cap: string;
  daily_limit: string;
  spent_last_24h: string;
  remaining_daily: string;
  allowed_merchants: string[];
  /** Present when `merchant` was passed. */
  merchant_allowed?: boolean;
}

const formatUsd = (base: bigint) => {
  const whole = base / 1_000_000n;
  const frac = (base % 1_000_000n).toString().padStart(6, "0").replace(/0{1,4}$/, "");
  return `${whole}.${frac}`;
};

/** Reads an AgentWallet's policy and current spend straight from the chain. */
export async function getSpendingStatus(
  wallet: `0x${string}`,
  options: { rpcUrl?: string; merchant?: `0x${string}` } = {},
): Promise<SpendingStatus> {
  const rpcUrl = options.rpcUrl ?? AEVUM_RPC_URL;
  const client = createPublicClient({
    chain: defineChain({
      id: AEVUM_CHAIN_ID,
      name: "QDay Aevum Testnet",
      nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } },
    }),
    transport: http(rpcUrl),
  });
  const read = <T>(functionName: string, args: readonly unknown[] = []) =>
    client.readContract({ address: wallet, abi: agentWalletAbi, functionName, args } as never) as Promise<T>;

  const [owner, agent, active, revoked, expiresAt, balance, cap, daily, spent, remaining, merchants, merchantAllowed] =
    await Promise.all([
      read<string>("owner"),
      read<string>("agent"),
      read<boolean>("isActive"),
      read<boolean>("revoked"),
      read<bigint>("expiresAt"),
      read<bigint>("balance"),
      read<bigint>("perPaymentCap"),
      read<bigint>("dailyLimit"),
      read<bigint>("spentLast24h"),
      read<bigint>("remainingDaily"),
      read<string[]>("allowedMerchants"),
      options.merchant ? read<boolean>("isMerchantAllowed", [options.merchant]) : Promise.resolve(undefined),
    ]);
  return {
    wallet,
    owner,
    agent,
    active,
    revoked,
    expires_at: new Date(Number(expiresAt) * 1000).toISOString(),
    balance: formatUsd(balance),
    per_payment_cap: formatUsd(cap),
    daily_limit: formatUsd(daily),
    spent_last_24h: formatUsd(spent),
    remaining_daily: formatUsd(remaining),
    allowed_merchants: merchants,
    ...(merchantAllowed === undefined ? {} : { merchant_allowed: merchantAllowed }),
  };
}
