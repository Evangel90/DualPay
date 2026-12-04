"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { CopyButton, formatDate, Notice, StatusBadge } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

interface Delivery {
  id: string;
  type: string;
  invoice: string;
  url: string;
  status: string;
  attempts: number;
  last_status_code: number | null;
  last_error: string | null;
  next_attempt_at: string | null;
  created_at: string;
  payload: string;
}
interface WebhookSettings {
  url: string | null;
  secret: string;
  signature_header: string;
  deliveries: Delivery[];
}

export default function WebhooksPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["webhooks"],
    queryFn: () => api<WebhookSettings>("/api/dashboard/webhooks"),
    refetchInterval: 5000,
  });
  const settings = query.data;
  // null = not edited yet, so the input shows the saved URL.
  const [draftUrl, setDraftUrl] = useState<string | null>(null);
  const url = draftUrl ?? settings?.url ?? "";
  const [open, setOpen] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function patch(body: Record<string, unknown>, done: string) {
    try {
      const updated = await api<WebhookSettings>("/api/dashboard/webhooks", { method: "PATCH", body });
      queryClient.setQueryData(["webhooks"], updated);
      setMessage({ tone: "ok", text: done });
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    }
  }

  if (!settings) return <p className="text-sm text-muted">Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="card space-y-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void patch({ url }, url ? "Endpoint saved." : "Endpoint removed.");
          }}
        >
          <label className="min-w-64 flex-1">
            <span className="label">Endpoint URL</span>
            <input className="input" type="url" value={url} onChange={(e) => setDraftUrl(e.target.value)} placeholder="https://example.com/webhooks/dualpay" />
          </label>
          <button className="btn">Save</button>
        </form>
        <div>
          <span className="label">Signing secret</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono rounded-lg bg-canvas px-3 py-2">{showSecret ? settings.secret : "whsec_••••••••••••••••"}</span>
            <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => setShowSecret(!showSecret)}>
              {showSecret ? "Hide" : "Reveal"}
            </button>
            <CopyButton value={settings.secret} />
            <button className="btn-danger px-2.5 py-1 text-xs" onClick={() => patch({ rotate_secret: true }, "New secret issued. Update your receiver.")}>
              Rotate
            </button>
          </div>
        </div>
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <p className="text-sm text-muted">
          Events: <span className="mono">invoice.paid</span>, <span className="mono">invoice.expired</span>,{" "}
          <span className="mono">invoice.refunded</span>. Each request carries{" "}
          <span className="mono">{settings.signature_header}: t=&lt;unix&gt;,v1=&lt;hex&gt;</span>, where v1 is
          HMAC-SHA256 of <span className="mono">&lt;t&gt;.&lt;raw body&gt;</span> with the signing secret. Failed
          deliveries are retried after 10 s, 30 s, 2 min, 10 min and 1 h.
        </p>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">Event</th>
              <th className="th">Invoice</th>
              <th className="th">Status</th>
              <th className="th">Attempts</th>
              <th className="th">Last result</th>
              <th className="th">Created</th>
              <th className="th" />
            </tr>
          </thead>
          <tbody>
            {settings.deliveries.map((d) => (
              <Fragment key={d.id}>
                <tr className="cursor-pointer hover:bg-canvas" onClick={() => setOpen(open === d.id ? null : d.id)}>
                  <td className="td mono">{d.type}</td>
                  <td className="td mono">{d.invoice}</td>
                  <td className="td">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="td">{d.attempts}</td>
                  <td className="td text-muted">{d.last_error ?? (d.last_status_code ? `HTTP ${d.last_status_code}` : "—")}</td>
                  <td className="td whitespace-nowrap text-muted">{formatDate(d.created_at)}</td>
                  <td className="td text-right">
                    {d.status !== "delivered" && (
                      <button
                        className="btn-secondary px-2.5 py-1 text-xs"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api(`/api/dashboard/webhooks/${d.id}/retry`, { method: "POST" });
                          await query.refetch();
                        }}
                      >
                        Retry now
                      </button>
                    )}
                  </td>
                </tr>
                {open === d.id && (
                  <tr>
                    <td className="td bg-canvas" colSpan={7}>
                      <p className="mb-1 text-xs text-muted">
                        POST {d.url}
                        {d.next_attempt_at && ` · next attempt ${formatDate(d.next_attempt_at)}`}
                      </p>
                      <pre className="mono overflow-x-auto whitespace-pre-wrap">{JSON.stringify(JSON.parse(d.payload), null, 2)}</pre>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {settings.deliveries.length === 0 && (
              <tr>
                <td className="td text-muted" colSpan={7}>
                  No deliveries yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
