"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CopyButton, formatDate, Notice, Panel, Skeleton, StatusBadge } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

interface ApiKey {
  id: string;
  label: string;
  prefix: string;
  status: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

/** Create, rotate and revoke API keys. A key's full value is shown once, right after it is made. */
export function ApiKeysPanel() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => api<{ data: ApiKey[] }>("/api/dashboard/api-keys"),
  });
  const keys = query.data?.data;
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      const result = (await action()) as { key?: string } | null;
      setFresh(result?.key ?? null);
      await query.refetch();
      void client.invalidateQueries({ queryKey: ["overview"] });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Panel
      id="api-keys"
      title="API keys"
      body={
        <>
          Send a key as <span className="mono">Authorization: Bearer &lt;key&gt;</span>. Only a SHA-256 hash is stored, so a key cannot be shown again.
        </>
      }
      flush
    >
      <div className="space-y-4 p-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api("/api/dashboard/api-keys", { body: { label } })).then(() => setLabel(""));
          }}
        >
          <label className="min-w-48 flex-1">
            <span className="label">Label</span>
            <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="For example: WooCommerce store" maxLength={60} />
          </label>
          <button className="btn">Create API key</button>
        </form>
        {fresh && (
          <div className="space-y-2 rounded-xl border border-paid-200 bg-paid-50 p-4">
            <span className="label text-paid-800">New key. Copy it now, it is not shown again.</span>
            <p className="mono rounded-lg border border-paid-200 bg-white p-3">{fresh}</p>
            <CopyButton value={fresh} label="Copy key" />
          </div>
        )}
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="stack-table w-full">
          <thead>
            <tr>
              <th className="th">Key</th>
              <th className="th">Label</th>
              <th className="th">Status</th>
              <th className="th">Last used</th>
              <th className="th" />
            </tr>
          </thead>
          <tbody>
            {keys === undefined && (
              <tr>
                <td className="td" colSpan={5}>
                  <Skeleton className="h-5 w-full" />
                </td>
              </tr>
            )}
            {keys?.map((key) => (
              <tr key={key.id}>
                <td className="td mono whitespace-nowrap">{key.prefix}…</td>
                <td className="td" data-label="Label">{key.label || "—"}</td>
                <td className="td whitespace-nowrap">
                  <StatusBadge status={key.status} />
                  {key.status === "expiring" && <span className="ml-2 text-xs text-muted">until {formatDate(key.expires_at)}</span>}
                </td>
                <td className="td whitespace-nowrap text-muted" data-label="Last used">{key.last_used_at ? formatDate(key.last_used_at) : "Never"}</td>
                <td className="td">
                  {key.status !== "revoked" && (
                    <div className="flex flex-wrap justify-end gap-2 max-md:justify-start max-md:gap-y-3">
                      {key.status === "active" && (
                        <>
                          <button
                            className="tap btn-secondary px-2.5 py-1 text-xs whitespace-nowrap"
                            title="Issue a replacement. This key keeps working for 24 hours."
                            onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { body: {} }))}
                          >
                            Rotate (24 h overlap)
                          </button>
                          <button
                            className="tap btn-secondary px-2.5 py-1 text-xs whitespace-nowrap"
                            title="Issue a replacement and stop this key at once"
                            onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { body: { immediate: true } }))}
                          >
                            Rotate now
                          </button>
                        </>
                      )}
                      <button className="tap btn-danger px-2.5 py-1 text-xs" onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { method: "DELETE" }))}>
                        Revoke
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {keys?.length === 0 && (
              <tr>
                <td className="td py-8 text-center text-muted" colSpan={5}>
                  No API keys yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
