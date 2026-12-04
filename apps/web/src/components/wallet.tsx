"use client";

import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { AEVUM_CHAIN_ID } from "@/lib/chain";
import { errorMessage } from "@/lib/api";
import { Notice, shorten } from "./ui";

/**
 * Connect / switch-network controls. Renders `children` only once a wallet is connected
 * on Aevum, so callers can assume a usable account.
 */
export function WalletGate({ children }: { children: (address: `0x${string}`) => React.ReactNode }) {
  const { address, chainId, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const switchChain = useSwitchChain();
  const disconnect = useDisconnect();

  if (!isConnected || !address) {
    return (
      <div className="space-y-2">
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            className="btn w-full"
            disabled={connect.isPending}
            onClick={() => connect.mutate({ connector, chainId: AEVUM_CHAIN_ID })}
          >
            {connect.isPending ? "Connecting…" : `Connect ${connector.name === "Injected" ? "wallet" : connector.name}`}
          </button>
        ))}
        {connect.error && (
          <Notice tone="bad">
            {errorMessage(connect.error)}. If you have no browser wallet, install MetaMask or open this page in your
            wallet&apos;s browser.
          </Notice>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted">
          Wallet <span className="mono text-ink">{shorten(address)}</span>
        </span>
        <button className="text-muted underline hover:text-ink" onClick={() => disconnect.mutate()}>
          Disconnect
        </button>
      </div>
      {chainId !== AEVUM_CHAIN_ID ? (
        <>
          {/* The wallet is asked to add the network first if it does not know it. */}
          <button
            className="btn w-full"
            disabled={switchChain.isPending}
            onClick={() => switchChain.mutate({ chainId: AEVUM_CHAIN_ID })}
          >
            {switchChain.isPending ? "Check your wallet…" : "Switch to QDay Aevum testnet"}
          </button>
          {switchChain.error && <Notice tone="bad">{errorMessage(switchChain.error)}</Notice>}
        </>
      ) : (
        children(address)
      )}
    </div>
  );
}
