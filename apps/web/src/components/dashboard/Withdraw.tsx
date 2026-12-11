"use client";

import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useCallback, useEffect, useState } from "react";
import { isAddress, parseUnits, toHex, type Address } from "viem";
import { AddressLink, Notice, Panel, formatDate, shorten } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { tokenDomain, transferWithAuthorizationTypes, TOKEN_DECIMALS } from "@/lib/chain";
import { PRIVY_ENABLED } from "@/lib/privy";
import { signWithPrivyWallet } from "@/lib/privyWallet";

interface Overview {
  wallet: Address;
  balance: string;
  token: Address;
  withdrawals: { id: string; to: string; amount: string; status: string; tx_hash: string; explorer_url: string; created_at: string }[];
}

/** Balance of the payout wallet and a gasless "send tUSD8 elsewhere", signed by the wallet and relayed by DualPay. */
export function Withdraw() {
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<Overview>("/api/dashboard/withdrawals")
        .then((d) => {
          setData(d);
          setLoadError(null);
        })
        .catch((err) => setLoadError(errorMessage(err))),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div id="withdraw">
      <Panel
        title="Withdraw"
        body="Payments are already in your payout wallet. Send tUSD8 from it to any address, such as an exchange or another wallet. You sign once; DualPay pays the gas."
      >
        {loadError && <Notice tone="bad">{loadError}</Notice>}
        {data && (
          <div className="space-y-4">
            <p className="text-sm">
              Balance of {shorten(data.wallet)}: <span className="text-lg font-semibold">{data.balance} tUSD8</span>
            </p>
            {PRIVY_ENABLED ? (
              <WithdrawForm data={data} onDone={load} />
            ) : (
              <Notice tone="bad">Sign-in is not configured, so your wallet cannot sign here.</Notice>
            )}
            {data.withdrawals.length > 0 && (
              <div>
                <span className="label">Recent withdrawals</span>
                <ul className="divide-y divide-line text-sm">
                  {data.withdrawals.map((w) => (
                    <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="font-medium">{w.amount} tUSD8</span>
                      <span className="text-muted">to</span>
                      <AddressLink address={w.to} />
                      <span className={w.status === "confirmed" ? "text-ok" : w.status === "failed" ? "text-bad" : "text-muted"}>{w.status}</span>
                      <a className="text-muted underline" href={w.explorer_url} target="_blank" rel="noreferrer">
                        transaction
                      </a>
                      <span className="text-muted">{formatDate(w.created_at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

function WithdrawForm({ data, onDone }: { data: Overview; onDone: () => void }) {
  const { connectWallet } = usePrivy();
  const { wallets } = useWallets();
  const wallet = wallets.find((w) => w.address.toLowerCase() === data.wallet.toLowerCase());
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  if (!wallet) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Notice>Connect your payout wallet {shorten(data.wallet)} to sign.</Notice>
        <button type="button" className="btn-secondary" onClick={() => connectWallet()}>
          Connect wallet
        </button>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!wallet) return;
    if (!isAddress(to)) return setMessage({ tone: "bad", text: "Enter a valid address: 0x followed by 40 hex characters." });
    setBusy(true);
    setMessage(null);
    try {
      const value = parseUnits(amount, TOKEN_DECIMALS);
      const validBefore = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
      const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const signature = await signWithPrivyWallet(wallet, {
        account: wallet.address as Address,
        domain: tokenDomain(data.token),
        types: transferWithAuthorizationTypes,
        primaryType: "TransferWithAuthorization",
        message: { from: data.wallet, to: to as Address, value, validAfter: 0n, validBefore, nonce },
      });
      const result = await api<{ amount: string; to: string }>("/api/dashboard/withdrawals", {
        body: { to, amount, valid_after: "0", valid_before: validBefore.toString(), nonce, signature },
      });
      setMessage({ tone: "ok", text: `Sent ${result.amount} tUSD8 to ${shorten(result.to)}.` });
      setAmount("");
      onDone();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block max-w-xl">
        <span className="label">Send to (address on QDay Aevum)</span>
        <input className="input mono" value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x…" spellCheck={false} required />
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block w-44">
          <span className="label">Amount (tUSD8)</span>
          <input className="input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required />
        </label>
        <button type="button" className="btn-secondary" onClick={() => setAmount(data.balance)}>
          Max
        </button>
        <button className="btn" disabled={busy || Number(data.balance) === 0}>
          {busy ? "Check your wallet…" : "Withdraw"}
        </button>
      </div>
      <p className="text-xs text-muted">Check the address: tokens sent to a wrong address cannot be recovered.</p>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </form>
  );
}
