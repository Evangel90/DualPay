import type { Address, Hex } from "viem";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

/** Server-side configuration. Read lazily so `next build` works without secrets. */
export const env = {
  get databaseUrl() {
    return optional("DATABASE_URL", "postgres://dualpay:dualpay@localhost:5433/dualpay");
  },
  get appUrl() {
    return optional("APP_URL", "http://localhost:3000").replace(/\/$/, "");
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  get rpcUrl() {
    return optional("AEVUM_RPC_URL", "https://rpc-test.qday.info");
  },
  get wsUrl() {
    return optional("AEVUM_WS_URL", "wss://rpc-test.qday.info");
  },
  get tokenAddress() {
    return optional("TUSD8_ADDRESS", "0x456569838f1d43009A91ebA4263147Afd7233483") as Address;
  },
  get routerAddress() {
    return required("ROUTER_ADDRESS") as Address;
  },
  /** Optional: enables the agent wallet dashboard page. */
  get agentWalletFactoryAddress() {
    return (process.env.AGENT_WALLET_FACTORY_ADDRESS || undefined) as Address | undefined;
  },
  get voucherSignerKey() {
    return required("VOUCHER_SIGNER_PRIVATE_KEY") as Hex;
  },
  /** Optional: without it, relayed payments and operator refunds are unavailable. */
  get relayerKey() {
    return (process.env.RELAYER_PRIVATE_KEY || undefined) as Hex | undefined;
  },
  get confirmations() {
    return BigInt(optional("CONFIRMATIONS", "2"));
  },
  /** Block the router was deployed at; the indexer starts here on first run. */
  get routerDeployBlock() {
    return process.env.ROUTER_DEPLOY_BLOCK ? BigInt(process.env.ROUTER_DEPLOY_BLOCK) : undefined;
  },
  /** Privy app (sign-in and merchant wallets). The app ID is public; the secret stays on the server. */
  get privyAppId() {
    return required("NEXT_PUBLIC_PRIVY_APP_ID");
  },
  get privyAppSecret() {
    return required("PRIVY_APP_SECRET");
  },
  get workerDisabled() {
    return process.env.DISABLE_WORKER === "1";
  },
};
