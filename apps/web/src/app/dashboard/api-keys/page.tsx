"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CopyButton, formatDate, Notice, StatusBadge } from "@/components/ui";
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

export default function ApiKeysPage() {
  const query = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => api<{ data: ApiKey[] }>("/api/dashboard/api-keys"),
  });
  const keys = query.data?.data;
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);


  async function run(action: () => Promise<{ key?: string } | unknown>) {
    setError(null);
    try {
      const result = (await action()) as { key?: string };
      setFresh(result?.key ?? null);
      await query.refetch();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <form
        className="card flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api("/api/dashboard/api-keys", { body: { label } })).then(() => setLabel(""));
        }}
      >
        <label className="min-w-48 flex-1">
          <span className="label">Label</span>
          <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. WooCommerce store" maxLength={60} />
        </label>
        <button className="btn">Create API key</button>
      </form>

      {fresh && (
        <div className="card space-y-2 border-ok/40">
          <span className="label">New key — copy it now, it is not shown again</span>
          <p className="mono rounded-lg bg-canvas p-3">{fresh}</p>
          <CopyButton value={fresh} label="Copy key" />
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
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
            {keys?.map((key) => (
              <tr key={key.id}>
                <td className="td mono">{key.prefix}…</td>
                <td className="td">{key.label || "—"}</td>
                <td className="td">
                  <StatusBadge status={key.status} />
                  {key.status === "expiring" && (
                    <span className="ml-2 text-xs text-muted">until {formatDate(key.expires_at)}</span>
                  )}
                </td>
                <td className="td text-muted">{formatDate(key.last_used_at)}</td>
                <td className="td">
                  {key.status !== "revoked" && (
                    <div className="flex justify-end gap-2">
                      {key.status === "active" && (
                        <>
                          <button
                            className="btn-secondary px-2.5 py-1 text-xs"
                            title="Issue a replacement; this key keeps working for 24 hours"
                            onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { body: {} }))}
                          >
                            Rotate (24h overlap)
                          </button>
                          <button
                            className="btn-secondary px-2.5 py-1 text-xs"
                            title="Issue a replacement and stop this key at once"
                            onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { body: { immediate: true } }))}
                          >
                            Rotate now
                          </button>
                        </>
                      )}
                      <button
                        className="btn-danger px-2.5 py-1 text-xs"
                        onClick={() => run(() => api(`/api/dashboard/api-keys/${key.id}`, { method: "DELETE" }))}
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">Keys are stored only as SHA-256 hashes. Send them as <span className="mono">Authorization: Bearer &lt;key&gt;</span>.</p>
    </div>
  );
}
