"use client";

import { useTimeline } from "./useTimeline";

/**
 * The HTTP 402 loop an agent runs, three invoices over: request the pay URL, get 402 with the requirements, sign
 * within its wallet's on-chain limits, retry and get 200. The rolling 24-hour spend fills by 3.00 tUSD8 per invoice.
 * Reduced motion shows the third invoice paid.
 */
const STAGES = [
  { code: "GET pay_url", title: "Request", body: "The agent opens the invoice's pay URL." },
  { code: "402 · 3.00 tUSD8", title: "Payment required", body: "The reply names the amount, token and merchant." },
  { code: "sign PayIntent", title: "Sign within limits", body: "The wallet contract checks cap, daily limit and allowlist." },
  { code: "200 OK", title: "Paid", body: "DualPay relays it. The agent gets a receipt." },
];
const PER_CALL = 3;
const SESSION_CAP = 20;
const ROUNDS = 3;
const STEP_MS = 1000;

export function AgentFlow() {
  const { ref, step } = useTimeline<HTMLDivElement>(STAGES.length * ROUNDS, STEP_MS);
  const stage = step % STAGES.length;
  const round = Math.floor(step / STAGES.length);
  const paidCalls = round + (stage >= 2 ? 1 : 0);
  const spent = paidCalls * PER_CALL;

  return (
    <div ref={ref} className="space-y-4">
      <p className="sr-only">
        An animation of the HTTP 402 loop: the agent requests an invoice&apos;s pay URL, receives 402 Payment Required for
        3.00 tUSD8, signs a payment its wallet contract allows, retries and receives 200 OK. Each paid invoice adds
        3.00 tUSD8 to the wallet&apos;s spend, out of a 20 tUSD8 daily limit.
      </p>
      <ol aria-hidden className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {STAGES.map((s, i) => {
          const active = i === stage;
          const done = i < stage;
          return (
            <li
              key={s.title}
              className={`relative space-y-3 rounded-2xl border p-4 transition-all duration-500 ${
                active ? "border-agent-400 bg-agent-500/15 shadow-[0_0_0_1px_rgb(251_191_36/0.35)]" : done ? "border-white/15 bg-white/[0.04]" : "border-white/10 bg-transparent"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-slate-500">0{i + 1}</span>
                <span
                  className={`h-2 w-2 rounded-full transition-colors duration-500 ${active ? "bg-agent-400" : done ? "bg-paid-400" : "bg-white/15"}`}
                />
              </div>
              <p className={`font-mono text-sm ${i === 1 ? "text-agent-300" : i === 3 ? "text-paid-300" : "text-white"}`}>{s.code}</p>
              <div className="space-y-1">
                <p className="text-sm font-medium text-white">{s.title}</p>
                <p className="text-xs leading-relaxed text-slate-400">{s.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-mono text-slate-400">get_spending_status</span>
          <span className="font-mono tabular-nums text-slate-300">
            <span className="text-white">{spent.toFixed(2)}</span> of {SESSION_CAP.toFixed(2)} tUSD8 in the last 24 h · max 5.00 per payment
          </span>
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {Array.from({ length: ROUNDS }, (_, i) => (
            <li
              key={i}
              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-all duration-500 ${
                i < paidCalls ? "border-agent-400/50 bg-agent-500/20 text-white" : "border-dashed border-white/15 text-slate-600"
              }`}
            >
              <span>#{i + 1}</span>
              <span>{i < paidCalls ? "3.00" : "—"}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
