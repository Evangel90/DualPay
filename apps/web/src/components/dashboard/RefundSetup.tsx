"use client";

import { usePrivy, useWallets, type ConnectedWallet } from "@privy-io/react-auth";
import { useCallback, useEffect, useState } from "react";
import { createWalletClient, custom, parseUnits, type Address } from "viem";
import { Notice, shorten } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { aevum, permitTypes, refundOperatorTypes, routerDomain, tokenDomain, TOKEN_DECIMALS } from "@/lib/chain";
import { PRIVY_ENABLED } from "@/lib/privy";

export interface RefundStatus {
  payout_address: Address;
  enabled: boolean;
  is_operator: boolean;
  allowance: string;
  operator: Address;
  router: Address;
  token: Address;
  chain_id: number;
  permit_nonce: string;
  operator_nonce: string;
}

/** Current refund setup of the payout address. `reload` refetches it. */
export function useRefundStatus() {
  const [status, setStatus] = useState<RefundStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      api<RefundStatus>("/api/dashboard/refunds")
        .then((s) => {
          setStatus(s);
          setError(null);
        })
        .catch((err) => setError(errorMessage(err))),
    [],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { status, error, reload };
}

/** Signs typed data with one of the merchant's Privy wallets (created or linked). */
async function signWith(wallet: ConnectedWallet, args: Parameters<ReturnType<typeof createWalletClient>["signTypedData"]>[0]) {
  if (wallet.walletClientType !== "privy") await wallet.switchChain(aevum.id).catch(() => null);
  const client = createWalletClient({ account: wallet.address as Address, chain: aevum, transport: custom(await wallet.getEthereumProvider()) });
  return client.signTypedData(args);
}

/**
 * Turns on refunds for the payout address with two signatures and no gas:
 * an allowance for the router (EIP-2612 permit) and a refund authorisation for the DualPay relayer.
 */
export function RefundSetup({ status, onChange }: { status: RefundStatus; onChange: () => void }) {
  return (
    <div className="space-y-3">
      {status.enabled ? (
        <Notice tone="ok">
          Refunds are on for {shorten(status.payout_address)}. DualPay can refund up to {status.allowance} tUSD8 more before you raise the limit.
        </Notice>
      ) : (
        <p className="text-sm text-muted">
          Refunds come out of your payout wallet, back to the original payer, and only up to what they paid. Allow it once with a signature;
          DualPay pays the gas.
        </p>
      )}
      {PRIVY_ENABLED ? (
        <RefundSetupForm status={status} onChange={onChange} />
      ) : (
        <Notice tone="bad">Sign-in is not configured, so your wallet cannot sign here.</Notice>
      )}
    </div>
  );
}

function RefundSetupForm({ status, onChange }: { status: RefundStatus; onChange: () => void }) {
  const { connectWallet } = usePrivy();
  const { wallets } = useWallets();
  const wallet = wallets.find((w) => w.address.toLowerCase() === status.payout_address.toLowerCase());
  const [allowance, setAllowance] = useState(status.enabled ? status.allowance : "100");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    if (!wallet) return;
    setBusy(true);
    setMessage(null);
    try {
      const value = parseUnits(allowance, TOKEN_DECIMALS);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
      const permit_signature = await signWith(wallet, {
        account: wallet.address as Address,
        domain: tokenDomain(status.token),
        types: permitTypes,
        primaryType: "Permit",
        message: { owner: status.payout_address, spender: status.router, value, nonce: BigInt(status.permit_nonce), deadline },
      });
      const operator_signature = status.is_operator
        ? undefined
        : await signWith(wallet, {
            account: wallet.address as Address,
            domain: routerDomain(status.router),
            types: refundOperatorTypes,
            primaryType: "RefundOperator",
            message: {
              merchant: status.payout_address,
              operator: status.operator,
              allowed: true,
              nonce: BigInt(status.operator_nonce),
              deadline,
            },
          });
      await api("/api/dashboard/refunds", {
        body: { allowance, deadline: Number(deadline), permit_signature, operator_signature },
      });
      setMessage({ tone: "ok", text: `Refunds are on. DualPay can refund up to ${allowance} tUSD8 in total before you raise the limit.` });
      onChange();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {wallet ? (
        <form onSubmit={enable} className="flex flex-wrap items-end gap-2">
          <label className="block w-48">
            <span className="label">Refund limit (tUSD8, in total)</span>
            <input className="input" value={allowance} onChange={(e) => setAllowance(e.target.value)} inputMode="decimal" required />
          </label>
          <button className={status.enabled ? "btn-secondary" : "btn"} disabled={busy}>
            {busy ? "Check your wallet…" : status.enabled ? "Change limit" : "Enable refunds"}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Notice>Connect your payout wallet {shorten(status.payout_address)} to sign.</Notice>
          <button type="button" className="btn-secondary" onClick={() => connectWallet()}>
            Connect wallet
          </button>
        </div>
      )}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </>
  );
}
