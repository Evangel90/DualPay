"use client";

import type { ConnectedWallet } from "@privy-io/react-auth";
import { createWalletClient, custom, type Address } from "viem";
import { aevum } from "./chain";

type SignTypedDataArgs = Parameters<ReturnType<typeof createWalletClient>["signTypedData"]>[0];

/** Signs EIP-712 typed data with one of the merchant's Privy wallets (created by Privy, or linked). */
export async function signWithPrivyWallet(wallet: ConnectedWallet, args: SignTypedDataArgs) {
  if (wallet.walletClientType !== "privy") await wallet.switchChain(aevum.id).catch(() => null);
  const client = createWalletClient({ account: wallet.address as Address, chain: aevum, transport: custom(await wallet.getEthereumProvider()) });
  return client.signTypedData(args);
}
