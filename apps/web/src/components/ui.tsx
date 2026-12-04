import type { ReactNode } from "react";
import { explorerAddress, explorerTx } from "@/lib/chain";

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-warn/10 text-warn",
  expiring: "bg-warn/10 text-warn",
  submitted: "bg-warn/10 text-warn",
  paid: "bg-ok/10 text-ok",
  delivered: "bg-ok/10 text-ok",
  active: "bg-ok/10 text-ok",
  confirmed: "bg-ok/10 text-ok",
  expired: "bg-muted/10 text-muted",
  revoked: "bg-muted/10 text-muted",
  refunded: "bg-accent/10 text-accent",
  partially_refunded: "bg-accent/10 text-accent",
  failed: "bg-bad/10 text-bad",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? "bg-muted/10 text-muted"}`}>
      {status.replace("_", " ")}
    </span>
  );
}

export const shorten = (value: string, head = 6, tail = 4) =>
  value.length > head + tail + 3 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;

export function TxLink({ hash, full = false }: { hash: string; full?: boolean }) {
  return (
    <a className="mono text-accent hover:underline" href={explorerTx(hash)} target="_blank" rel="noreferrer">
      {full ? hash : shorten(hash, 10, 8)}
    </a>
  );
}

export function AddressLink({ address, full = false }: { address: string; full?: boolean }) {
  return (
    <a className="mono text-accent hover:underline" href={explorerAddress(address)} target="_blank" rel="noreferrer">
      {full ? address : shorten(address)}
    </a>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "bad" | "ok"; children: ReactNode }) {
  const tones = { info: "border-line bg-canvas text-ink", bad: "border-bad/30 bg-bad/5 text-bad", ok: "border-ok/30 bg-ok/5 text-ok" };
  return <div className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]}`}>{children}</div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-line py-2.5 first:border-t-0 sm:flex-row sm:gap-4">
      <dt className="w-40 shrink-0 text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  return (
    <button
      type="button"
      className="btn-secondary px-2.5 py-1 text-xs"
      onClick={(e) => {
        void navigator.clipboard.writeText(value);
        const el = e.currentTarget;
        el.textContent = "Copied";
        setTimeout(() => (el.textContent = label), 1200);
      }}
    >
      {label}
    </button>
  );
}

export const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
