"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { parseUnits } from "viem";
import { AddressLink, CopyButton, formatDate, Notice, Panel, Row, Skeleton, StatusBadge, TxLink } from "@/components/ui";
import { WalletGate } from "@/components/wallet";
import { api, ApiRequestError, errorMessage } from "@/lib/api";
import { routerAbi, TOKEN_DECIMALS } from "@/lib/chain";
import { ensureAllowance, sendAndWait } from "@/lib/tx";
import type { Invoice } from "@/lib/types";
import { useMe } from "../../layout";

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(
    () =>
      api<Invoice>(`/v1/invoices/${id}`)
        .then(setInvoice)
        .catch((err) => {
          if (err instanceof ApiRequestError && err.status === 404) setNotFound(true);
        }),
    [id],
  );
  useEffect(() => {
    void load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  if (notFound) return <Notice tone="bad">Invoice not found.</Notice>;
  if (!invoice) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }
  const refundable = invoice.status === "paid" || invoice.status === "partially_refunded";

  return (
    <>
      <div className="space-y-3">
        <Link href="/dashboard/payments" className="text-sm text-muted hover:text-ink">
          ← Payments
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-semibold tracking-[-0.02em]">{invoice.description || "Invoice"}</h1>
              <StatusBadge status={invoice.status} />
            </div>
            <p className="font-mono text-xs text-muted">{invoice.id}</p>
          </div>
          <p className="text-3xl font-semibold tracking-[-0.04em] tabular-nums">
            {invoice.amount} <span className="text-base font-normal text-muted">{invoice.currency}</span>
          </p>
        </div>
      </div>

      <Panel title="Details">
      <dl>
        <Row label="Amount">
          {invoice.amount} {invoice.currency}
          {invoice.refunded_amount !== "0.00" && <span className="text-muted"> · refunded {invoice.refunded_amount}</span>}
        </Row>
        <Row label="Description">{invoice.description ?? "—"}</Row>
        <Row label="Created">{formatDate(invoice.created_at)}</Row>
        <Row label="Expires">{formatDate(invoice.expires_at)}</Row>
        <Row label="Paid to">
          <AddressLink address={invoice.merchant.address} full />
        </Row>
        <Row label="Checkout page (people)">
          <span className="flex flex-wrap items-center gap-2">
            <a className="mono text-signal-700 hover:underline" href={invoice.checkout_url} target="_blank" rel="noreferrer">
              {invoice.checkout_url}
            </a>
            <CopyButton value={invoice.checkout_url} />
          </span>
        </Row>
        <Row label="Pay URL (agents, HTTP 402)">
          <span className="flex flex-wrap items-center gap-2">
            <span className="mono">{invoice.pay_url}</span>
            <CopyButton value={invoice.pay_url} />
          </span>
        </Row>
        {invoice.payment && (
          <>
            <Row label="Paid">{formatDate(invoice.payment.paid_at)}</Row>
            <Row label="Payer">{invoice.payment.payer && <AddressLink address={invoice.payment.payer} full />}</Row>
            <Row label="Transaction">
              <TxLink hash={invoice.payment.tx_hash} full />
            </Row>
          </>
        )}
        {Object.keys(invoice.metadata).length > 0 && (
          <Row label="Metadata">
            <pre className="mono whitespace-pre-wrap">{JSON.stringify(invoice.metadata, null, 2)}</pre>
          </Row>
        )}
        <Row label="On-chain invoice id">
          <span className="mono">{invoice.chain.invoice.id}</span>
        </Row>
      </dl>
      </Panel>

      {refundable && <RefundPanel invoice={invoice} onDone={load} />}
    </>
  );
}

function RefundPanel({ invoice, onDone }: { invoice: Invoice; onDone: () => void }) {
  const me = useMe();
  const remaining = (Number(invoice.amount) - Number(invoice.refunded_amount)).toFixed(2);
  const [amount, setAmount] = useState(remaining);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad" | "info"; text: string } | null>(null);
  // How much the relayer may refund in total before the merchant approves more.
  const [allowance, setAllowance] = useState(remaining);

  async function run(label: string, action: () => Promise<string>) {
    setBusy(label);
    setMessage(null);
    try {
      setMessage({ tone: "ok", text: await action() });
      onDone();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }

  const viaRelayer = () =>
    run("relayer", async () => {
      await api(`/v1/invoices/${invoice.id}/refund`, { body: { amount } });
      return "Refund submitted. The status updates once the transaction is confirmed.";
    });

  const viaWallet = (wallet: `0x${string}`) =>
    run("wallet", async () => {
      const value = parseUnits(amount, TOKEN_DECIMALS);
      await ensureAllowance(me.token, wallet, me.router, value);
      await sendAndWait({
        address: me.router,
        abi: routerAbi,
        functionName: "refund",
        args: [invoice.chain.invoice.id as `0x${string}`, value],
      });
      return "Refund sent. The status updates once the transaction is confirmed.";
    });

  const enableRelayer = (wallet: `0x${string}`) =>
    run("setup", async () => {
      if (!me.relayer) throw new Error("This server has no relayer configured");
      await sendAndWait({
        address: me.router,
        abi: routerAbi,
        functionName: "setRefundOperator",
        args: [me.relayer, true],
      });
      await ensureAllowance(me.token, wallet, me.router, parseUnits(allowance, TOKEN_DECIMALS));
      return `API refunds enabled. DualPay can refund up to ${allowance} tUSD8 in total before you approve more.`;
    });

  return (
    <Panel
      title="Refund"
      body="Refunds go from your payout address back to the original payer. DualPay never holds your funds: send the refund from your wallet, or let the DualPay relayer trigger it within an allowance you approve."
    >
      <label className="block w-40">
        <span className="label">Amount (max {remaining})</span>
        <input className="input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
      </label>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" disabled={busy !== null} onClick={viaRelayer}>
          {busy === "relayer" ? "Submitting…" : "Refund via DualPay relayer"}
        </button>
      </div>
      <div className="max-w-sm border-t border-line pt-4">
        <WalletGate>
          {(wallet) =>
            wallet.toLowerCase() !== invoice.merchant.address.toLowerCase() ? (
              <Notice tone="bad">
                Connect the payout address {invoice.merchant.address} to refund from your wallet.
              </Notice>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button className="btn" disabled={busy !== null} onClick={() => viaWallet(wallet)}>
                  {busy === "wallet" ? "Check your wallet…" : "Refund with wallet"}
                </button>
              </div>
            )
          }
        </WalletGate>
      </div>
      <div className="max-w-xl space-y-3 border-t border-line pt-4">
        <p className="text-sm font-medium">API refunds</p>
        <p className="text-sm text-muted">
          To refund through the API, your store plugin or the relayer button above, allow DualPay to trigger refunds from your
          payout address. You choose a total allowance. Each refund uses some of it, and refunds stop when it runs out until you
          approve more.
        </p>
        <WalletGate>
          {(wallet) =>
            wallet.toLowerCase() !== invoice.merchant.address.toLowerCase() ? (
              <Notice tone="bad">Connect the payout address {invoice.merchant.address} to enable API refunds.</Notice>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <label className="block w-44">
                  <span className="label">Allowance (tUSD8)</span>
                  <input className="input" value={allowance} onChange={(e) => setAllowance(e.target.value)} inputMode="decimal" />
                </label>
                <button className="btn-secondary" disabled={busy !== null} onClick={() => enableRelayer(wallet)}>
                  {busy === "setup" ? "Check your wallet…" : "Enable API refunds"}
                </button>
              </div>
            )
          }
        </WalletGate>
      </div>
    </Panel>
  );
}
