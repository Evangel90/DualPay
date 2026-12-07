"use client";

import Link from "next/link";
import { Icon } from "@/components/ui";
import type { Overview } from "./overview";

/**
 * A setup checklist for new merchants. Every item reflects real state from the server, and the whole card goes away
 * once they are all done.
 */
export function GettingStarted({ overview }: { overview: Overview }) {
  const steps = [
    { done: true, title: "Create your account", body: "Done when you signed up with a passkey.", href: "/dashboard/account" },
    { done: overview.counts.invoices > 0, title: "Create an invoice", body: "Pick an amount and get a link to share.", href: "#new-link" },
    { done: overview.counts.paid > 0, title: "Get your first payment", body: "Share the link, or pay it yourself to try it.", href: "#new-link" },
    { done: overview.active_api_keys > 0, title: "Create an API key", body: "For your store plugin or your own server.", href: "/dashboard/developers#api-keys" },
    { done: overview.webhook_url_set, title: "Set a webhook URL", body: "So your server hears when an invoice is paid.", href: "/dashboard/developers#webhooks" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const nextIndex = steps.findIndex((s) => !s.done);

  return (
    <section aria-labelledby="getting-started" className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="getting-started" className="text-[15px] font-semibold tracking-tight">
          Get set up
        </h2>
        <p className="text-sm text-muted">
          {done} of {steps.length} done
        </p>
      </div>
      <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-canvas">
        <div className="h-full rounded-full bg-paid-500 transition-[width] duration-500" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((s, i) => {
          const next = i === nextIndex;
          const cardClass = `group flex h-full gap-3 rounded-xl border p-3.5 transition-colors ${
            s.done ? "border-slate-100 bg-slate-50" : next ? "border-ink ring-1 ring-ink hover:bg-slate-50" : "border-line hover:border-slate-300 hover:bg-slate-50"
          }`;
          const body = (
            <>
              <span
                aria-hidden
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  s.done ? "bg-paid-500 text-white" : next ? "bg-ink text-white" : "border border-slate-300 text-slate-600"
                }`}
              >
                {s.done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className={`block text-sm font-medium ${s.done ? "text-slate-500 line-through decoration-slate-300" : ""}`}>
                  {s.title}
                  <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                </span>
                {!s.done && <span className="block text-[13px] leading-snug text-muted">{s.body}</span>}
              </span>
            </>
          );
          return (
            <li key={s.title} aria-current={next ? "step" : undefined}>
              {s.done ? (
                <div className={cardClass}>{body}</div>
              ) : s.href.startsWith("#") ? (
                <a href={s.href} className={cardClass}>
                  {body}
                </a>
              ) : (
                <Link href={s.href} className={cardClass}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
