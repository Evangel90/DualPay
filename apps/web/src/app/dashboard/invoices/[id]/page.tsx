"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { AddressLink, CopyButton, formatDate, Notice, Panel, Row, Skeleton, StatusBadge, TxLink } from "@/components/ui";
import { RefundSetup, useRefundStatus } from "@/components/dashboard/RefundSetup";
import { api, ApiRequestError, errorMessage } from "@/lib/api";
import type { Invoice } from "@/lib/types";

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
        <Row label="Pay URL (agents, x402)">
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
  const remaining = (Number(invoice.amount) - Number(invoice.refunded_amount)).toFixed(2);
  const [amount, setAmount] = useState(remaining);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const refunds = useRefundStatus();
  // Refunds come out of the address the invoice was paid to, which differs if the payout address changed since.
  const otherAddress =
    refunds.status && refunds.status.payout_address.toLowerCase() !== invoice.merchant.address.toLowerCase();

  async function refund(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api(`/v1/invoices/${invoice.id}/refund`, { body: { amount } });
      setMessage({ tone: "ok", text: "Refund submitted. The status updates once the transaction is confirmed." });
      onDone();
      void refunds.reload();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Refund"
      body="Refunds go from the payout wallet back to the original payer. DualPay never holds your funds and pays the gas."
    >
      {refunds.error && <Notice tone="bad">{refunds.error}</Notice>}
      {otherAddress ? (
        <Notice>
          This invoice was paid to {invoice.merchant.address}, not your current payout wallet. Refund it through the API once refunds are
          enabled for that address.
        </Notice>
      ) : refunds.status && !refunds.status.enabled ? (
        <RefundSetup status={refunds.status} onChange={refunds.reload} />
      ) : (
        <form onSubmit={refund} className="flex flex-wrap items-end gap-2">
          <label className="block w-40">
            <span className="label">Amount (max {remaining})</span>
            <input className="input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required />
          </label>
          <button className="btn" disabled={busy || !refunds.status}>
            {busy ? "Submitting…" : "Refund"}
          </button>
        </form>
      )}
      {refunds.status?.enabled && !otherAddress && (
        <p className="text-sm text-muted">
          Refund limit left: {refunds.status.allowance} tUSD8.{" "}
          <Link className="underline" href="/dashboard/account#refunds">
            Change it
          </Link>
        </p>
      )}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </Panel>
  );
}
