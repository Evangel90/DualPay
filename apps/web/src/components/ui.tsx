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

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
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
      className="tap btn-secondary px-2.5 py-1 text-xs"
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

/* Dashboard building blocks -------------------------------------------------------------------------------------- */

const ICONS = {
  home: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  bot: "M12 4v3M7 7h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9.5 12.5h.01M14.5 12.5h.01M9.5 16h5",
  code: "M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14",
  user: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.8-3.6 3.6-6 7-6s6.2 2.4 7 6",
  book: "M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10",
  external: "M14 5h5v5M19 5l-8 8M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M4 12h15M13 6l6 6-6 6",
  menu: "M4 8h16M4 16h16",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  out: "M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9",
} as const;
export type IconName = keyof typeof ICONS;

/** A small line icon in the same hand as the marketing site's. */
export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The heading at the top of a dashboard page, with an optional action on the right. */
export function PageHeader({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
        {body && <p className="max-w-2xl text-sm leading-relaxed text-muted">{body}</p>}
      </div>
      {action}
    </div>
  );
}

/** A card with a titled header row. `flush` drops the body padding, for tables. */
export function Panel({
  id,
  title,
  body,
  action,
  flush = false,
  children,
}: {
  id?: string;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="space-y-0.5">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {body && <p className="max-w-2xl text-sm text-muted">{body}</p>}
        </div>
        {action}
      </div>
      <div className={flush ? "" : "space-y-4 p-5"}>{children}</div>
    </section>
  );
}

/** A grey placeholder bar shown while data loads. */
export function Skeleton({ className = "h-4 w-24" }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-md bg-slate-200/80 ${className}`} />;
}

/** How long ago or how far ahead a time is, in words. */
export function relativeTime(iso: string | Date): string {
  const then = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  const seconds = Math.round((then - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 5) return "just now";
  const [value, unit] =
    abs < 60 ? [abs, "second"] : abs < 3600 ? [Math.round(abs / 60), "minute"] : abs < 86_400 ? [Math.round(abs / 3600), "hour"] : [Math.round(abs / 86_400), "day"];
  const text = `${value} ${unit}${value === 1 ? "" : "s"}`;
  return seconds < 0 ? `${text} ago` : `in ${text}`;
}
