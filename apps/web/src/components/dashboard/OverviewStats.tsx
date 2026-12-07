"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui";
import type { Overview } from "./overview";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The numbers a merchant checks first: what came in, what is still open, and what went back. */
export function OverviewStats({ overview }: { overview: Overview | undefined }) {
  const o = overview;
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Total received" value={o?.received} unit={o?.currency} footer={o && `${plural(o.counts.paid, "paid invoice")}, sent straight to your address`} />
      <Stat label="After refunds" value={o?.net} unit={o?.currency} footer={o && (o.refunded === "0.00" ? "Nothing refunded" : `Received minus ${o.refunded} refunded`)} />
      <Stat label="Awaiting payment" value={o?.pending_amount} unit={o?.currency} footer={o && `${plural(o.counts.pending, "open invoice")}, ${o.counts.expired} expired unpaid`} />
      <Stat label="Refunded" value={o?.refunded} unit={o?.currency} footer={o && `Across ${plural(o.counts.refunded, "invoice")}`} />
    </dl>
  );
}

function Stat({ label, value, unit, footer }: { label: string; value: string | undefined; unit: string | undefined; footer: ReactNode }) {
  return (
    <div className="space-y-1 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[1.75rem] font-semibold tracking-[-0.03em] tabular-nums">
        {value === undefined ? (
          <Skeleton className="my-1.5 h-7 w-28" />
        ) : (
          <>
            {value} <span className="text-sm font-normal text-muted">{unit}</span>
          </>
        )}
      </dd>
      <dd className="min-h-4 text-xs text-muted">{footer || <Skeleton className="h-3 w-32" />}</dd>
    </div>
  );
}
