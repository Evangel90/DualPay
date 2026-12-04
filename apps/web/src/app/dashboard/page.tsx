"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Field, formatDate, Notice, StatusBadge } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Invoice } from "@/lib/types";

interface InvoicePage {
  data: Invoice[];
  has_more: boolean;
}

export default function InvoicesPage() {
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Newest page refreshes on a timer; older pages are appended on demand.
  const newest = useQuery({
    queryKey: ["invoices"],
    queryFn: () => api<InvoicePage>("/v1/invoices?limit=50"),
    refetchInterval: 5000,
  });
  const [older, setOlder] = useState<InvoicePage | null>(null);

  const seen = new Set(newest.data?.data.map((inv) => inv.id));
  const invoices = newest.data && [...newest.data.data, ...(older?.data.filter((inv) => !seen.has(inv.id)) ?? [])];
  const hasMore = older ? older.has_more : (newest.data?.has_more ?? false);

  async function loadMore() {
    if (!invoices?.length) return;
    const page = await api<InvoicePage>(`/v1/invoices?limit=50&starting_after=${invoices[invoices.length - 1].id}`);
    setOlder({ data: [...(older?.data ?? []), ...page.data], has_more: page.has_more });
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/v1/invoices", { body: { amount, description: description || undefined } });
      setAmount("");
      setDescription("");
      await newest.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="card flex flex-wrap items-end gap-3">
        <div className="w-36">
          <Field label="Amount (tUSD8)">
            <input
              className="input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="12.50"
              inputMode="decimal"
              pattern="^\d+(\.\d{1,6})?$"
              required
            />
          </Field>
        </div>
        <div className="min-w-48 flex-1">
          <Field label="Description">
            <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
          </Field>
        </div>
        <button className="btn" disabled={busy}>
          {busy ? "Creating…" : "Create invoice"}
        </button>
        {error && (
          <div className="w-full">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">Invoice</th>
              <th className="th">Amount</th>
              <th className="th">Status</th>
              <th className="th">Description</th>
              <th className="th">Created</th>
            </tr>
          </thead>
          <tbody>
            {invoices?.map((inv) => (
              <tr key={inv.id} className="hover:bg-canvas">
                <td className="td">
                  <Link className="mono text-accent hover:underline" href={`/dashboard/invoices/${inv.id}`}>
                    {inv.id}
                  </Link>
                </td>
                <td className="td whitespace-nowrap">
                  {inv.amount} {inv.currency}
                </td>
                <td className="td">
                  <StatusBadge status={inv.status} />
                </td>
                <td className="td max-w-64 truncate text-muted">{inv.description ?? "—"}</td>
                <td className="td whitespace-nowrap text-muted">{formatDate(inv.created_at)}</td>
              </tr>
            ))}
            {invoices?.length === 0 && (
              <tr>
                <td className="td text-muted" colSpan={5}>
                  No invoices yet. Create one above or with POST /v1/invoices.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <button className="btn-secondary" onClick={loadMore}>
          Load more
        </button>
      )}
    </div>
  );
}
