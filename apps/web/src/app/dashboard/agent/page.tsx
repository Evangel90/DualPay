"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { formatUnits, isAddress, parseUnits } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { useConnection } from "wagmi";
import { readContract } from "wagmi/actions";
import { AddressLink, CopyButton, Field, formatDate, Notice, PageHeader, Panel, Row, Skeleton, StatusBadge, TxLink } from "@/components/ui";
import { WalletGate } from "@/components/wallet";
import { api, errorMessage } from "@/lib/api";
import { AEVUM_CHAIN_ID, agentWalletAbi, agentWalletFactoryAbi, erc20Abi, TOKEN_DECIMALS } from "@/lib/chain";
import { sendAndWait } from "@/lib/tx";
import { wagmiConfig } from "@/lib/wagmi";
import { useMe } from "../layout";

type Address = `0x${string}`;
const usd = (value: bigint) => Number(formatUnits(value, TOKEN_DECIMALS)).toFixed(2);
const toBase = (value: string) => parseUnits(value, TOKEN_DECIMALS);

interface WalletPayment {
  invoice_id: string;
  merchant: string;
  amount: string;
  tx_hash: string;
  paid_at: string | null;
}

export default function AgentWalletPage() {
  const me = useMe();
  if (!me.agent_wallet_factory) {
    return (
      <>
        <PageHeader title="Agent wallet" />
        <Notice>Agent wallets are not configured on this server (AGENT_WALLET_FACTORY_ADDRESS is not set).</Notice>
      </>
    );
  }
  const factory = me.agent_wallet_factory;
  return (
    <>
      <PageHeader
        title="Agent wallet"
        body="Fund a wallet contract for an AI agent and set what it may spend. The agent key can only pay DualPay invoices, and the contract itself enforces the limits, so a misbehaving agent cannot exceed them. The wallet you connect here is the owner."
      />
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <p className="label">Owner wallet</p>
        <div className="max-w-sm">
          <WalletGate>{() => null}</WalletGate>
        </div>
      </div>
      <OwnerGate factory={factory} />
    </>
  );
}

/** Shows the wallets once an owner wallet is connected on Aevum. */
function OwnerGate({ factory }: { factory: Address }) {
  const { address, chainId, isConnected } = useConnection();
  if (!isConnected || !address || chainId !== AEVUM_CHAIN_ID) return null;
  return <OwnerView owner={address} factory={factory} />;
}

function OwnerView({ owner, factory }: { owner: Address; factory: Address }) {
  const wallets = useQuery({
    queryKey: ["agent-wallets", owner],
    queryFn: () =>
      readContract(wagmiConfig, {
        address: factory,
        abi: agentWalletFactoryAbi,
        functionName: "walletsOf",
        args: [owner],
        chainId: AEVUM_CHAIN_ID,
      }),
  });

  return (
    <div className="space-y-6">
      {wallets.data?.length === 0 && <Notice>This address owns no agent wallets yet. Create one below.</Notice>}
      {[...(wallets.data ?? [])].reverse().map((wallet) => (
        <WalletCard key={wallet} wallet={wallet} owner={owner} />
      ))}
      <CreateWallet factory={factory} onCreated={() => wallets.refetch()} />
    </div>
  );
}

async function loadWallet(wallet: Address) {
  const read = <T,>(functionName: string) =>
    readContract(wagmiConfig, { address: wallet, abi: agentWalletAbi, functionName, chainId: AEVUM_CHAIN_ID } as never) as Promise<T>;
  const [agent, cap, daily, expiresAt, revoked, active, spent, remaining, balance] = await Promise.all([
    read<Address>("agent"),
    read<bigint>("perPaymentCap"),
    read<bigint>("dailyLimit"),
    read<bigint>("expiresAt"),
    read<boolean>("revoked"),
    read<boolean>("isActive"),
    read<bigint>("spentLast24h"),
    read<bigint>("remainingDaily"),
    read<bigint>("balance"),
  ]);

  const merchants = await read<Address[]>("allowedMerchants");
  const payments = await api<{ data: WalletPayment[] }>(`/api/agent-wallets/${wallet}/payments`)
    .then((r) => r.data)
    .catch(() => []);
  return {
    agent,
    cap,
    daily,
    expiresAt,
    revoked,
    active,
    spent,
    remaining,
    balance,
    merchants,
    payments,
  };
}

function WalletCard({ wallet, owner }: { wallet: Address; owner: Address }) {
  const me = useMe();
  const query = useQuery({ queryKey: ["agent-wallet", wallet], queryFn: () => loadWallet(wallet), refetchInterval: 6000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ cap?: string; daily?: string; days?: string; merchant: string; amount: string; agent: string }>({
    merchant: "",
    amount: "10",
    agent: "",
  });
  const data = query.data;
  if (!data) {
    return (
      <div className="card space-y-3">
        <p className="mono text-muted">{wallet}</p>
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const cap = form.cap ?? usd(data.cap);
  const daily = form.daily ?? usd(data.daily);
  const spentPct = data.daily > 0n ? Math.min(100, Number((data.spent * 100n) / data.daily)) : 0;

  async function run(label: string, action: () => Promise<unknown>) {
    setBusy(label);
    setError(null);
    try {
      await action();
      await query.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }
  const call = (functionName: string, args: readonly unknown[]) =>
    sendAndWait({ address: wallet, abi: agentWalletAbi, functionName, args });

  return (
    <Panel
      title="Agent wallet"
      body={
        <span className="flex flex-wrap items-center gap-2">
          <AddressLink address={wallet} full />
          <CopyButton value={wallet} />
        </span>
      }
      action={<StatusBadge status={data.revoked ? "revoked" : data.active ? "active" : "expired"} />}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Balance", usd(data.balance)],
          ["Per-payment cap", usd(data.cap)],
          ["Left today", usd(data.remaining)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-canvas px-4 py-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-xl font-semibold tracking-[-0.03em] tabular-nums">
              {value} <span className="text-xs font-normal text-muted">tUSD8</span>
            </p>
          </div>
        ))}
      </div>

      <div>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <span>
            Spent in the last 24 h: <strong>{usd(data.spent)}</strong> of {usd(data.daily)} tUSD8
          </span>
          <span className="text-muted">{usd(data.remaining)} left</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-canvas">
          <div className={`h-full rounded-full ${spentPct >= 100 ? "bg-bad" : "bg-agent-500"}`} style={{ width: `${spentPct}%` }} />
        </div>
      </div>

      <dl>
        <Row label="Daily limit">{usd(data.daily)} tUSD8 per rolling 24 h</Row>
        <Row label="Expires">{new Date(Number(data.expiresAt) * 1000).toLocaleString()}</Row>
        <Row label="Agent key">
          <span className="mono">{data.agent}</span>
        </Row>
        <Row label="Allowed merchants">
          {data.merchants.length === 0 ? (
            <span className="text-muted">None. The agent cannot pay anyone.</span>
          ) : (
            <ul className="space-y-1">
              {data.merchants.map((merchant) => (
                <li key={merchant} className="flex flex-wrap items-center gap-2">
                  <span className="mono">{merchant}</span>
                  {merchant.toLowerCase() === me.payout_address.toLowerCase() && <span className="text-xs text-muted">(you)</span>}
                  <button
                    className="tap text-xs text-bad underline"
                    disabled={busy !== null}
                    onClick={() => run("merchant", () => call("setMerchantAllowed", [merchant, false]))}
                  >
                    remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Row>
      </dl>

      {error && <Notice tone="bad">{error}</Notice>}

      <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const expiresAt = form.days ? BigInt(Math.floor(Date.now() / 1000) + Number(form.days) * 86_400) : data.expiresAt;
            void run("limits", () => call("setLimits", [toBase(cap), toBase(daily), expiresAt]));
          }}
        >
          <span className="label">Limits</span>
          <div className="flex gap-2">
            <input className="input min-w-0" value={cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} title="Per-payment cap (tUSD8)" aria-label="Per-payment cap" />
            <input className="input min-w-0" value={daily} onChange={(e) => setForm({ ...form, daily: e.target.value })} title="Daily limit (tUSD8)" aria-label="Daily limit" />
            <input className="input min-w-0" value={form.days ?? ""} onChange={(e) => setForm({ ...form, days: e.target.value })} placeholder="days" title="New expiry, in days from now (blank = unchanged)" aria-label="Expiry in days" />
          </div>
          <p className="text-xs text-muted">Per-payment cap · daily limit · expiry in days from now (blank keeps it)</p>
          <button className="btn-secondary" disabled={busy !== null}>
            {busy === "limits" ? "Check your wallet…" : "Update limits"}
          </button>
        </form>

        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isAddress(form.merchant)) return setError("Enter a valid merchant address");
            void run("merchant", () => call("setMerchantAllowed", [form.merchant, true])).then(() => setForm({ ...form, merchant: "" }));
          }}
        >
          <span className="label">Allow a merchant</span>
          <input className="input mono" value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value.trim() })} placeholder="0x… payout address" />
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={busy !== null}>
              {busy === "merchant" ? "Check your wallet…" : "Allow"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setForm({ ...form, merchant: me.payout_address })}>
              Use my payout address
            </button>
          </div>
        </form>

        <div className="space-y-2">
          <span className="label">Funds (tUSD8)</span>
          <input className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} inputMode="decimal" />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-secondary"
              disabled={busy !== null}
              onClick={() =>
                run("fund", () => sendAndWait({ address: me.token, abi: erc20Abi, functionName: "transfer", args: [wallet, toBase(form.amount)] }))
              }
            >
              {busy === "fund" ? "Check your wallet…" : "Deposit"}
            </button>
            <button className="btn-secondary" disabled={busy !== null} onClick={() => run("withdraw", () => call("withdraw", [owner, toBase(form.amount)]))}>
              {busy === "withdraw" ? "Check your wallet…" : "Withdraw to me"}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="label">Agent key</span>
          <input className="input mono" value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value.trim() })} placeholder="0x… new agent address" />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-secondary"
              disabled={busy !== null || !isAddress(form.agent)}
              onClick={() => run("agent", () => call("setAgent", [form.agent]))}
              title="Installs a new agent key and lifts any revoke"
            >
              {busy === "agent" ? "Check your wallet…" : "Replace agent key"}
            </button>
            <button className="btn-danger" disabled={busy !== null || data.revoked} onClick={() => run("revoke", () => call("revoke", []))}>
              {busy === "revoke" ? "Check your wallet…" : data.revoked ? "Revoked" : "Revoke agent"}
            </button>
          </div>
        </div>
      </div>

      {data.payments.length > 0 && (
        <div className="border-t border-line pt-4">
          <span className="label">Payments by this wallet</span>
          <ul className="space-y-1 text-sm">
            {data.payments.map((p) => (
              <li key={p.tx_hash} className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 break-all">
                  {p.amount} tUSD8 to {p.merchant} <span className="text-muted">· {formatDate(p.paid_at)}</span>
                </span>
                <TxLink hash={p.tx_hash} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function CreateWallet({ factory, onCreated }: { factory: Address; onCreated: () => void }) {
  const me = useMe();
  const [agent, setAgent] = useState("");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [cap, setCap] = useState("5");
  const [daily, setDaily] = useState("20");
  const [days, setDays] = useState("30");
  const [allowSelf, setAllowSelf] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!isAddress(agent)) return setError("Enter the agent's address, or generate a key");
    setBusy(true);
    setError(null);
    try {
      await sendAndWait({
        address: factory,
        abi: agentWalletFactoryAbi,
        functionName: "createWallet",
        args: [
          agent,
          toBase(cap),
          toBase(daily),
          BigInt(Math.floor(Date.now() / 1000) + Number(days) * 86_400),
          allowSelf ? [me.payout_address] : [],
        ],
      });
      onCreated();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Create an agent wallet" body="Deploys a wallet contract owned by the connected wallet. Fund it afterwards with a deposit.">
    <form onSubmit={create} className="space-y-4">
      <Field label="Agent address (the key your agent signs with)">
        <div className="flex flex-wrap gap-2">
          <input className="input mono min-w-0 flex-1 basis-64" value={agent} onChange={(e) => setAgent(e.target.value.trim())} placeholder="0x…" />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const key = generatePrivateKey();
              setGeneratedKey(key);
              setAgent(privateKeyToAccount(key).address);
            }}
          >
            Generate a key
          </button>
        </div>
      </Field>
      {generatedKey && (
        <Notice>
          <p className="mb-1">
            New agent private key, generated in this browser and not sent anywhere. Give it to your agent as
            AGENT_PRIVATE_KEY. It is not shown again.
          </p>
          <p className="mono">{generatedKey}</p>
          <div className="mt-2">
            <CopyButton value={generatedKey} label="Copy key" />
          </div>
        </Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Per-payment cap (tUSD8)">
          <input className="input" value={cap} onChange={(e) => setCap(e.target.value)} inputMode="decimal" required />
        </Field>
        <Field label="Daily limit (tUSD8)">
          <input className="input" value={daily} onChange={(e) => setDaily(e.target.value)} inputMode="decimal" required />
        </Field>
        <Field label="Expires after (days)">
          <input className="input" value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" required />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={allowSelf} onChange={(e) => setAllowSelf(e.target.checked)} />
        Allow payments to my store ({me.payout_address.slice(0, 8)}…)
      </label>
      {error && <Notice tone="bad">{error}</Notice>}
      <button className="btn" disabled={busy}>
        {busy ? "Check your wallet…" : "Create wallet"}
      </button>
    </form>
    </Panel>
  );
}
