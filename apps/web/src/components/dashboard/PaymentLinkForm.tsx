"use client";

import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { useState } from "react";
import { CopyButton, Field, Icon, Notice, Panel, relativeTime } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Invoice } from "@/lib/types";

/** How long a link stays payable. The API allows one minute to seven days. */
const EXPIRY = [
  { seconds: 900, label: "15 minutes" },
  { seconds: 1800, label: "30 minutes" },
  { seconds: 3600, label: "1 hour" },
  { seconds: 86_400, label: "24 hours" },
  { seconds: 7 * 86_400, label: "7 days" },
];

/**
 * Creates an invoice from the dashboard and shows its two doors: the checkout link (with a QR code) for people and
 * the pay URL for agents.
 */
export function PaymentLinkForm() {
  const client = useQueryClient();
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [expiresIn, setExpiresIn] = useState(1800);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ invoice: Invoice; qr: string | null } | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const invoice = await api<Invoice>("/v1/invoices", {
        body: { amount, description: description.trim() || undefined, expires_in: expiresIn },
      });
      const qr = await QRCode.toDataURL(invoice.checkout_url, { margin: 1, width: 320 }).catch(() => null);
      setCreated({ invoice, qr });
      setAmount("");
      setDescription("");
      void client.invalidateQueries({ queryKey: ["overview"] });
      void client.invalidateQueries({ queryKey: ["invoices"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    const { invoice, qr } = created;
    return (
      <Panel
        id="new-link"
        title="Your link is ready"
        body={
          <>
            {invoice.description ? `${invoice.description} · ` : ""}
            <span className="font-medium text-ink tabular-nums">
              {invoice.amount} {invoice.currency}
            </span>{" "}
            · expires {relativeTime(invoice.expires_at)}
          </>
        }
        action={
          <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setCreated(null)}>
            <Icon name="plus" className="h-4 w-4" />
            New link
          </button>
        }
      >
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code for the checkout link" width={160} height={160} className="shrink-0 rounded-xl border border-line bg-white p-2" />
          )}
          <div className="w-full min-w-0 space-y-4">
            <div>
              <span className="label">Checkout link, for people</span>
              <div className="flex gap-2">
                <input readOnly value={invoice.checkout_url} onFocus={(e) => e.target.select()} aria-label="Checkout link" className="input min-w-0 truncate bg-canvas font-mono" />
                <CopyButton value={invoice.checkout_url} />
              </div>
            </div>
            <div>
              <span className="label">Pay URL, for AI agents (x402)</span>
              <div className="flex gap-2">
                <input readOnly value={invoice.pay_url} onFocus={(e) => e.target.select()} aria-label="Pay URL" className="input min-w-0 truncate bg-canvas font-mono" />
                <CopyButton value={invoice.pay_url} />
              </div>
            </div>
            <a href={invoice.checkout_url} target="_blank" rel="noopener noreferrer" className="btn-secondary">
              Preview checkout
              <Icon name="external" className="h-4 w-4" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </div>
        <p className="text-xs text-muted">Once it is paid it shows up under Payments by itself, after the chain confirms it.</p>
      </Panel>
    );
  }

  return (
    <Panel id="new-link" title="Create a payment link" body="One invoice with two doors: a checkout page for people and a pay URL for agents.">
      <form onSubmit={create} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (tUSD8)">
            <input
              className="input tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim())}
              placeholder="25.00"
              inputMode="decimal"
              pattern="^\d+(\.\d{1,6})?$"
              title="A number with up to 6 decimal places, such as 25.00"
              required
            />
          </Field>
          <Field label="Expires after">
            <select className="input" value={expiresIn} onChange={(e) => setExpiresIn(Number(e.target.value))}>
              {EXPIRY.map((x) => (
                <option key={x.seconds} value={x.seconds}>
                  {x.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description (optional, your customer sees it)">
              <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="Order 1001" />
            </Field>
          </div>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">You receive the full amount at your payout address. DualPay takes no fee.</p>
          <button className="btn" disabled={busy}>
            {busy ? "Creating…" : "Create link"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
