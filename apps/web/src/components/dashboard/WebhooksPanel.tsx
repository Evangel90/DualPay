"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { CopyButton, formatDate, Notice, Panel, Skeleton, StatusBadge } from "@/components/ui";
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
interface ApiEndpoint {
  id: string;
  url: string;
  created_at: string;
}
interface WebhookSettings {
  url: string | null;
  secret: string;
  signature_header: string;
  endpoints: ApiEndpoint[];
  deliveries: Delivery[];
}
interface TestResult {
  status: string;
  status_code: number | null;
  error: string | null;
}

const pretty = (payload: string) => {
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    return payload;
  }
};

/** The webhook endpoint, its signing secret, a test button, and the log of what was sent. */
export function WebhooksPanel() {
  const client = useQueryClient();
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
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function patch(body: Record<string, unknown>, done: string) {
    try {
      const updated = await api<WebhookSettings>("/api/dashboard/webhooks", { method: "PATCH", body });
      client.setQueryData(["webhooks"], updated);
      void client.invalidateQueries({ queryKey: ["overview"] });
      setDraftUrl(null);
      setMessage({ tone: "ok", text: done });
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    }
  }

  async function removeEndpoint(endpoint: ApiEndpoint) {
    if (!confirm(`Stop sending events to ${endpoint.url}? The app that added it will stop hearing about payments.`)) return;
    try {
      await api(`/v1/webhook_endpoints/${endpoint.id}`, { method: "DELETE" });
      await query.refetch();
      setMessage({ tone: "ok", text: "Endpoint deleted." });
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    }
  }

  async function sendTest() {
    setTesting(true);
    setMessage(null);
    try {
      const result = await api<TestResult>("/api/dashboard/webhooks/test", { method: "POST" });
      setMessage(
        result.status === "delivered"
          ? { tone: "ok", text: `Test event delivered. Your endpoint answered HTTP ${result.status_code}.` }
          : { tone: "bad", text: `Test event not accepted: ${result.error ?? "no response"}.` },
      );
      await query.refetch();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Panel
      id="webhooks"
      title="Webhooks"
      body="DualPay sends a signed POST to your endpoint when an invoice is paid, expires or is refunded."
      flush
    >
      {!settings ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      ) : (
        <>
          <div className="space-y-4 p-5">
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
              <button
                type="button"
                className="btn-secondary"
                disabled={testing || !settings.url}
                title={settings.url ? "Sends a signed ping event to the saved endpoint" : "Save an endpoint URL first"}
                onClick={sendTest}
              >
                {testing ? "Sending…" : "Send test event"}
              </button>
            </form>
            <div>
              <span className="label">Signing secret</span>
              <div className="flex flex-wrap items-center gap-2 max-lg:gap-y-3">
                <span className="mono rounded-xl bg-canvas px-3 py-2">{showSecret ? settings.secret : "whsec_••••••••••••••••"}</span>
                <button className="tap btn-secondary px-2.5 py-1 text-xs" onClick={() => setShowSecret(!showSecret)}>
                  {showSecret ? "Hide" : "Reveal"}
                </button>
                <CopyButton value={settings.secret} />
                <button className="tap btn-danger px-2.5 py-1 text-xs" onClick={() => patch({ rotate_secret: true }, "New secret issued. Update your receiver.")}>
                  Rotate
                </button>
              </div>
            </div>
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
            {settings.endpoints.length > 0 && (
              <div>
                <span className="label">Added by your apps</span>
                <p className="mb-2 text-sm text-muted">
                  The Shopify app, the WooCommerce plugin and anything else using your API key can add endpoints. Each gets every event, signed with its own secret.
                </p>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {settings.endpoints.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                      <span className="mono min-w-0 flex-1 break-all">{e.url}</span>
                      <span className="text-xs whitespace-nowrap text-muted">Added {formatDate(e.created_at)}</span>
                      <button type="button" className="tap btn-danger px-2.5 py-1 text-xs" onClick={() => removeEndpoint(e)}>
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-sm leading-relaxed text-muted">
              Events: <span className="mono">invoice.paid</span>, <span className="mono">invoice.expired</span>, <span className="mono">invoice.refunded</span>, and{" "}
              <span className="mono">ping</span> for the test button. Each request carries <span className="mono">{settings.signature_header}: t=&lt;unix&gt;,v1=&lt;hex&gt;</span>, where v1
              is HMAC-SHA256 of <span className="mono">&lt;t&gt;.&lt;raw body&gt;</span> with the signing secret. Failed deliveries are retried after 10 s, 30 s, 2 min, 10 min and 1 h.
            </p>
          </div>
          <div className="overflow-x-auto border-t border-line">
            <table className="stack-table w-full">
              <caption className="border-b border-line px-4 py-2.5 text-left text-xs font-medium text-muted">Delivery log, last 50</caption>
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
                      <td className="td mono whitespace-nowrap">{d.type}</td>
                      <td className="td mono" data-label="Invoice">{d.type === "ping" ? "—" : d.invoice}</td>
                      <td className="td">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="td tabular-nums" data-label="Attempts">{d.attempts}</td>
                      <td className="td text-muted" data-label="Last result">{d.last_error ?? (d.last_status_code ? `HTTP ${d.last_status_code}` : "—")}</td>
                      <td className="td whitespace-nowrap text-muted">{formatDate(d.created_at)}</td>
                      <td className="td text-right max-md:text-left">
                        {d.status !== "delivered" && (
                          <button
                            className="tap btn-secondary px-2.5 py-1 text-xs whitespace-nowrap"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await api(`/api/dashboard/webhooks/${d.id}/retry`, { method: "POST" }).catch(() => null);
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
                          <pre className="mono overflow-x-auto whitespace-pre-wrap">{pretty(d.payload)}</pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {settings.deliveries.length === 0 && (
                  <tr>
                    <td className="td py-8 text-center text-muted" colSpan={7}>
                      No deliveries yet. Save an endpoint and send a test event.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}
