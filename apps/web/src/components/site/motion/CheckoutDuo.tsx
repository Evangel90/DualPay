"use client";

import { useState, type ReactNode } from "react";
import { useTimeline } from "./useTimeline";

/**
 * The landing page's hero scene: a person pays one invoice on the checkout page with a single signature, while an AI
 * agent pays another over HTTP 402 from a wallet with on-chain limits. Both land on the merchant as exact tUSD8.
 * Drawn in HTML and CSS, stepped by useTimeline; with reduced motion it shows the finished state.
 */
const STEPS = 16;
const STEP_MS = 700;

// Human: 1 wallet connects, 3 presses Pay, 3-4 signing, 5 paid. Agent: 2 GET, 3 402, 5-6 signs, 7 retries, 8 200.
// Merchant: 6 the person's order lands, 9 the agent's order lands. 10-15 hold.
const at = (step: number, from: number) => step >= from;

const PERSON_ICON = "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.8-3.6 3.6-6 7-6s6.2 2.4 7 6";
const AGENT_ICON = "M12 4v3M7 7h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9.5 12.5h.01M14.5 12.5h.01";
// Phones show one payer at a time: the person until their payment lands, then the agent.
const AGENT_FROM = 6;

type Payer = "person" | "agent";

export function CheckoutDuo() {
  const { ref, step } = useTimeline<HTMLDivElement>(STEPS, STEP_MS);
  const [picked, setPicked] = useState<Payer | null>(null);
  const shown: Payer = picked ?? (at(step, AGENT_FROM) ? "agent" : "person");
  // On phones the payer not shown sits underneath, invisible, so both share one height and nothing jumps.
  const hide = (p: Payer) => (shown === p ? "" : "max-lg:invisible max-lg:opacity-0");

  return (
    <div ref={ref} className="relative">
      <p className="sr-only">
        An animation: a customer pays Merchant Store 25.00 tUSD8 on the checkout page by connecting a wallet and
        signing once, with no gas. At the same time an AI agent requests another invoice&apos;s pay URL, gets 402 Payment
        Required for 3.00 tUSD8, signs within its wallet&apos;s on-chain limits, retries and gets 200 OK. The merchant
        receives both payments as exact tUSD8.
      </p>

      {/* Phones: choose which payer to watch. It follows the animation until tapped. */}
      <div className="mb-3 flex justify-center lg:hidden">
        <div role="group" aria-label="Show a payer" className="flex gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1">
          {(
            [
              { id: "person", label: "A person", icon: PERSON_ICON, on: "bg-signal-500 text-white" },
              { id: "agent", label: "An AI agent", icon: AGENT_ICON, on: "bg-agent-400 text-ink" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={shown === t.id}
              onClick={() => setPicked(t.id)}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-300 ${
                shown === t.id ? t.on : "text-slate-400 hover:text-white"
              }`}
            >
              <Glyph d={t.icon} className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-hidden className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_5rem_minmax(0,0.92fr)_5rem_minmax(0,1fr)] lg:gap-0">
        {/* Phones: both payers in one cell. Desktop: the wrapper dissolves and each takes its own column. */}
        <div className="grid lg:contents">
          <div className={`flex flex-col transition-opacity duration-500 max-lg:[grid-area:1/1] lg:col-start-1 lg:row-start-1 ${hide("person")}`}>
            <HumanCheckout step={step} />
          </div>
          <div className={`flex flex-col transition-opacity duration-500 max-lg:[grid-area:1/1] lg:col-start-5 lg:row-start-1 ${hide("agent")}`}>
            <AgentTerminal step={step} />
          </div>
        </div>
        <div className="hidden lg:col-start-2 lg:row-start-1 lg:block">
          <Connector active={step === 5} done={at(step, 6)} tone="signal" label="25.00 tUSD8" />
        </div>
        {/* Phones: the payment travels down to the merchant. */}
        <div className="flex flex-col items-center gap-1.5 lg:hidden">
          <span className={`h-5 w-px bg-linear-to-b ${shown === "person" ? "from-signal-400/70" : "from-agent-400/70"} to-paid-400/70`} />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Settles in tUSD8</span>
          <span className="h-5 w-px bg-linear-to-b from-paid-400/70 to-paid-400/20" />
        </div>
        <div className="flex flex-col lg:col-start-3 lg:row-start-1">
          <MerchantFeed step={step} />
        </div>
        <div className="hidden lg:col-start-4 lg:row-start-1 lg:block">
          <Connector active={step === 8} done={at(step, 9)} tone="agent" label="3.00 tUSD8" reverse />
        </div>
      </div>
    </div>
  );
}

function Lane({ icon, label, tone, phone = true }: { icon: ReactNode; label: string; tone: "signal" | "agent" | "musd"; phone?: boolean }) {
  const color = { signal: "bg-signal-500 text-white", agent: "bg-agent-400 text-ink", musd: "bg-paid-400 text-ink" }[tone];
  return (
    <p className={`mb-2.5 items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400 ${phone ? "flex" : "hidden lg:flex"}`}>
      <span className={`flex h-5 w-5 items-center justify-center rounded-md ${color}`}>{icon}</span>
      {label}
    </p>
  );
}

const methods = [
  { id: "SIGN", label: "One signature", note: "No gas. DualPay relays it." },
  { id: "WALLET", label: "Approve and pay", note: "Two transactions from your wallet." },
];

function HumanCheckout({ step }: { step: number }) {
  const picked = at(step, 1);
  const pressing = step === 3;
  const signing = step === 3 || step === 4;
  const paid = at(step, 5);
  return (
    <div className="flex flex-1 flex-col">
      <Lane label="A person" tone="signal" phone={false} icon={<Glyph d={PERSON_ICON} />} />
      <div className="flex-1 overflow-hidden rounded-2xl bg-white text-ink shadow-lift ring-1 ring-black/5">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <span className="text-[13px] font-semibold tracking-tight">Merchant Store</span>
          <span className="font-mono text-[10px] text-slate-500">Order 1001 · 14:52 left</span>
        </div>
        <div className="space-y-3 p-4">
          <div className="space-y-1 text-[12px] text-slate-600">
            {/* Phones skip the line items to keep the hero short. */}
            <div className="hidden space-y-1 sm:block">
              <Line l="2 × Flat white" r="11.00" />
              <Line l="1 × Croissant" r="4.50" />
              <Line l="Beans, 250 g" r="9.50" />
            </div>
            <div className="flex justify-between text-[13px] font-semibold text-ink sm:border-t sm:border-slate-200 sm:pt-1.5">
              <span>Total</span>
              <span className="tabular-nums">25.00 tUSD8</span>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px]">
            <span className="text-slate-500">Wallet</span>
            <span className={`flex items-center gap-1.5 font-mono transition-opacity duration-300 ${picked ? "text-ink" : "text-slate-400"}`}>
              <span className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${picked ? "bg-paid-500" : "bg-slate-300"}`} />
              {picked ? "0x7099…79C8" : "Not connected"}
            </span>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 text-[12px]">
            {methods.map((m, i) => {
              const selected = m.id === "SIGN";
              return (
                <div
                  key={m.id}
                  className={`border-slate-200 px-3 py-2 transition-colors duration-300 ${i > 0 ? "border-t" : ""} ${selected ? "bg-signal-50/70" : ""}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors duration-300 ${selected ? "border-ink" : "border-slate-300"}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full bg-ink transition-transform duration-300 ${selected ? "scale-100" : "scale-0"}`} />
                    </span>
                    <span className={selected ? "font-medium" : "text-slate-600"}>{m.label}</span>
                  </div>
                  <p className="pl-[1.4rem] text-[11px] text-slate-500">{m.note}</p>
                </div>
              );
            })}
          </div>
          <div
            className={`flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-medium transition-all duration-300 ${
              paid ? "bg-paid-500 text-white" : "bg-ink text-white"
            } ${pressing ? "scale-[0.97]" : ""}`}
          >
            {paid ? (
              <>
                <Glyph d="M5 12.5l4.5 4.5L19 7.5" className="h-4 w-4" /> Paid
              </>
            ) : signing ? (
              <>
                <span className="h-3.5 w-3.5 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin" /> Sign once…
              </>
            ) : (
              "Pay 25.00 tUSD8"
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const agentLines = [
  { from: 0, text: "task: pay the invoice for order 1002", tone: "text-slate-500" },
  { from: 2, text: "GET /v1/invoices/inv_7c1e…/pay", tone: "text-slate-200" },
  { from: 3, text: "← 402 Payment Required", tone: "text-agent-300" },
  { from: 3, text: "   3.00 tUSD8 · x402 v2", tone: "text-slate-500" },
  { from: 5, text: "sign PayIntent · AgentWallet", tone: "text-slate-200" },
  { from: 6, text: "   ✓ cap 5.00 / payment · 20.00 / day", tone: "text-paid-300" },
  { from: 7, text: "GET …/pay  PAYMENT-SIGNATURE", tone: "text-slate-200" },
  { from: 8, text: "← 200 OK · receipt", tone: "font-semibold text-paid-300" },
];

function AgentTerminal({ step }: { step: number }) {
  return (
    <div className="flex flex-1 flex-col">
      <Lane label="An AI agent" tone="agent" phone={false} icon={<Glyph d={AGENT_ICON} />} />
      <div className="flex-1 overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-lift">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <span className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          </span>
          <span className="font-mono text-[10px] text-slate-500">agent · @dualpay/sdk</span>
        </div>
        <div className="min-h-[13.25rem] space-y-1.5 overflow-hidden p-4 font-mono text-[11.5px] leading-relaxed">
          {agentLines.map((l, i) => (
            <p
              key={i}
              className={`whitespace-pre transition-all duration-300 ${l.tone} ${at(step, l.from) ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
            >
              {l.text}
            </p>
          ))}
          <p className={`text-slate-500 transition-opacity ${at(step, 8) ? "opacity-0" : "opacity-100"}`}>
            <span className="inline-block h-3.5 w-1.5 translate-y-0.5 bg-agent-400 motion-safe:animate-pulse" />
          </p>
        </div>
      </div>
    </div>
  );
}

function MerchantFeed({ step }: { step: number }) {
  const rows = [
    { from: 6, amount: "+25.00", what: "Order 1001", via: "Paid on the checkout page", who: "Person", tone: "bg-signal-500 text-white" },
    { from: 9, amount: "+3.00", what: "Order 1002", via: "Paid over HTTP 402", who: "Agent", tone: "bg-agent-400 text-ink" },
  ];
  const total = at(step, 9) ? "28.00" : at(step, 6) ? "25.00" : "0.00";
  return (
    <div className="flex flex-1 flex-col">
      <Lane label="The merchant" tone="musd" icon={<Glyph d="M4 9l1.5-5h13L20 9M4 9h16M5 11v9h14v-9" />} />
      <div className="flex flex-1 flex-col overflow-hidden rounded-2xl bg-white text-ink shadow-lift ring-1 ring-black/5">
        <div className="border-b border-slate-200 px-4 py-3">
          <p className="text-[13px] font-semibold tracking-tight">Payments</p>
          <p className="text-[11px] text-slate-500">Settled on QDay Aevum in tUSD8</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => {
            const shown = at(step, r.from);
            return (
              <li key={r.what} className="relative flex items-center gap-3 px-4 py-3">
                {/* Until the payment lands: a faint empty slot, so the card never looks blank. */}
                <span
                  className={`absolute inset-x-4 inset-y-2 flex items-center rounded-lg border border-dashed border-slate-200 px-3 font-mono text-[10px] text-slate-400 transition-opacity duration-500 ${shown ? "opacity-0" : "opacity-100"}`}
                >
                  Waiting for {r.who === "Agent" ? "an agent" : "a customer"}…
                </span>
                <span className={`rounded-md px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider transition-opacity duration-500 ${r.tone} ${shown ? "" : "opacity-0"}`}>{r.who}</span>
                <span className={`min-w-0 flex-1 transition-opacity duration-500 ${shown ? "" : "opacity-0"}`}>
                  <span className="block truncate text-[12px] font-medium">{r.what}</span>
                  <span className="block text-[11px] text-slate-500">{r.via}</span>
                </span>
                <span className={`font-mono text-[13px] font-semibold tabular-nums text-paid-700 ${shown ? "pop-in" : "opacity-0"}`}>{r.amount}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-auto flex items-end justify-between gap-3 px-4 pb-4 pt-5">
          <span className="text-[11px] leading-snug text-slate-500">
            Total received
            <span className="block">Same contract, exact amounts</span>
          </span>
          <span key={total} className={`text-right tabular-nums ${at(step, 6) ? "pop-in" : ""}`}>
            <span className="text-[1.75rem] font-semibold leading-none tracking-[-0.04em] text-ink">{total}</span>
            <span className="ml-1 text-[12px] font-medium text-slate-500">tUSD8</span>
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px]">
          <span className="text-slate-500">Payer to merchant · non-custodial</span>
          <span className="flex items-center gap-1 font-medium text-paid-700">
            <Glyph d="M5 12.5l4.5 4.5L19 7.5" className="h-3.5 w-3.5" /> Exact tUSD8
          </span>
        </div>
      </div>
    </div>
  );
}

function Connector({ active, done, tone, label, reverse = false }: { active: boolean; done: boolean; tone: "signal" | "agent"; label: string; reverse?: boolean }) {
  const dot = tone === "signal" ? "bg-signal-400 shadow-[0_0_14px_4px_rgb(100_136_255/0.55)]" : "bg-agent-400 shadow-[0_0_14px_4px_rgb(251_191_36/0.55)]";
  const line = tone === "signal" ? "bg-signal-400/70" : "bg-agent-400/70";
  return (
    <div className="relative hidden h-full items-center lg:flex">
      <div className="relative mx-1 h-px w-full bg-white/15">
        <div className={`absolute inset-y-0 ${reverse ? "right-0" : "left-0"} transition-all duration-700 ${line} ${done ? "w-full" : "w-0"}`} />
        {active && (
          <span
            className={`flow-dot absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${dot}`}
            style={reverse ? { animationDirection: "reverse" } : undefined}
          />
        )}
      </div>
      <span
        className={`absolute left-1/2 top-[calc(50%+0.6rem)] -translate-x-1/2 whitespace-nowrap font-mono text-[9px] uppercase tracking-wider transition-opacity ${
          active || done ? "text-slate-400 opacity-100" : "opacity-0"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function Line({ l, r }: { l: string; r: string }) {
  return (
    <div className="flex justify-between">
      <span>{l}</span>
      <span className="tabular-nums">{r}</span>
    </div>
  );
}

function Glyph({ d, className = "h-3 w-3" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}
