"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The landing page's hero: four places a merchant can take a payment, each acted out in a small scene, all ending in
 * the same receipt. It plays through the places on its own while on screen; choosing a tab jumps to that place. With
 * reduced motion nothing advances by itself and each scene shows its paid state.
 */
type Surface = {
  id: string;
  tab: string;
  summary: string;
  guide: { href: string; label: string };
  amount: string;
  payer: string;
  payerKind: "A person" | "An AI agent";
  via: string;
};

const SURFACES: Surface[] = [
  {
    id: "store",
    tab: "Online store",
    summary: "Add DualPay to WooCommerce or Shopify. Customers choose tUSD8 at checkout.",
    guide: { href: "/guides", label: "Store guides" },
    amount: "25.00",
    payer: "0x7099…79C8",
    payerKind: "A person",
    via: "WooCommerce order 1001",
  },
  {
    id: "site",
    tab: "Your own site",
    summary: "One API call creates an invoice. Send the customer to its checkout page.",
    guide: { href: "/docs#quickstart", label: "API quickstart" },
    amount: "25.00",
    payer: "0x7099…79C8",
    payerKind: "A person",
    via: "Your site, order 1001",
  },
  {
    id: "link",
    tab: "Payment link",
    summary: "Create a link in the dashboard and send it, or show its QR code.",
    guide: { href: "/guides/payment-links", label: "Payment links guide" },
    amount: "25.00",
    payer: "0x7099…79C8",
    payerKind: "A person",
    via: "Payment link",
  },
  {
    id: "agent",
    tab: "AI agent",
    summary: "Every invoice has a pay URL that an agent can pay over HTTP 402.",
    guide: { href: "/guides/ai-agents", label: "AI agents guide" },
    amount: "3.00",
    payer: "0x5FC8…5707",
    payerKind: "An AI agent",
    via: "Pay URL, order 1002",
  },
];

// Phases of one scene: 0 shown, 1 the customer acts, 2 the payment is on its way, 3 paid, 4-5 hold.
const PHASES = 6;
const PHASE_MS = 950;

export function SurfaceSwitcher() {
  const ref = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState(0);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || !visible) return;
    const t = setInterval(() => setTick((n) => (n + 1) % (PHASES * SURFACES.length)), PHASE_MS);
    return () => clearInterval(t);
  }, [reduced, visible]);

  const index = Math.floor(tick / PHASES);
  const phase = reduced ? 3 : tick % PHASES;
  const surface = SURFACES[index];
  const paid = phase >= 3;

  return (
    <div ref={ref}>
      <div role="tablist" aria-label="Where you sell" className="flex gap-1 overflow-x-auto pb-px">
        {SURFACES.map((s, i) => {
          const selected = i === index;
          return (
            <button
              key={s.id}
              role="tab"
              type="button"
              id={`surface-tab-${s.id}`}
              aria-selected={selected}
              aria-controls="surface-panel"
              onClick={() => setTick(i * PHASES)}
              className={`relative shrink-0 rounded-t-2xl px-4 py-3 text-[15px] font-medium transition-colors sm:px-6 ${
                selected ? "bg-white text-ink" : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              {s.tab}
            </button>
          );
        })}
      </div>

      <div
        id="surface-panel"
        role="tabpanel"
        aria-labelledby={`surface-tab-${surface.id}`}
        className={`grid overflow-hidden rounded-b-3xl rounded-tr-3xl bg-white text-ink shadow-lift lg:grid-cols-[1.15fr_0.85fr] ${index === 0 ? "" : "rounded-tl-3xl"}`}
      >
        <div className="flex min-h-[25rem] flex-col gap-6 p-5 sm:p-8">
          <p className="max-w-xl text-[17px] leading-relaxed text-slate-600">
            {surface.summary}{" "}
            <Link href={surface.guide.href} className="font-medium whitespace-nowrap text-ink underline decoration-signal-400 decoration-2 underline-offset-4">
              {surface.guide.label}
            </Link>
          </p>
          <div aria-hidden className="flex flex-1 items-center">
            {surface.id === "store" && <StoreScene phase={phase} />}
            {surface.id === "site" && <SiteScene phase={phase} />}
            {surface.id === "link" && <LinkScene phase={phase} />}
            {surface.id === "agent" && <AgentScene phase={phase} />}
          </div>
        </div>
        <Receipt surface={surface} phase={phase} paid={paid} />
      </div>
    </div>
  );
}

/* The receipt every scene ends in ------------------------------------------------------------------------------- */

function Receipt({ surface, phase, paid }: { surface: Surface; phase: number; paid: boolean }) {
  const settling = phase === 2;
  return (
    <div className="flex flex-col justify-between gap-8 border-t border-slate-200 bg-canvas p-5 sm:p-8 lg:border-t-0 lg:border-l">
      <div>
        <p className="text-sm text-slate-500">What you see</p>
        <p className="mt-3 flex items-baseline gap-2 font-display text-6xl font-semibold tracking-[-0.04em] tabular-nums">
          {surface.amount}
          <span className="text-xl font-medium tracking-normal text-slate-500">tUSD8</span>
        </p>
        <p
          className={`mt-4 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors duration-300 ${
            paid ? "bg-paid-600 text-white" : settling ? "bg-agent-100 text-agent-900" : "bg-slate-200 text-slate-600"
          }`}
        >
          {paid ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : (
            <span className={`h-2 w-2 rounded-full ${settling ? "bg-agent-500 motion-safe:animate-pulse" : "bg-slate-400"}`} />
          )}
          {paid ? "Paid" : settling ? "Confirming on QDay Aevum" : "Waiting for payment"}
        </p>
      </div>
      <dl className="space-y-3 text-sm">
        <Line label="Sold through" value={surface.via} />
        <Line label="Paid by" value={paid ? `${surface.payerKind}, ${surface.payer}` : "Not yet"} mono={paid} />
        <Line label="Paid to" value="Your address, 0x3C44…93BC" />
        <Line label="Held by DualPay" value="Nothing, at any point" />
      </dl>
    </div>
  );
}

function Line({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-slate-200 pt-3">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={`text-right font-medium ${mono ? "tabular-nums" : ""}`}>{value}</dd>
    </div>
  );
}

/* Scenes --------------------------------------------------------------------------------------------------------- */

function Frame({ title, children, square = false }: { title: string; children: ReactNode; square?: boolean }) {
  return (
    <div className={`w-full overflow-hidden border border-slate-200 bg-white ${square ? "rounded-none" : "rounded-2xl"}`}>
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
        <span className="flex gap-1.5">
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          <span className="h-2 w-2 rounded-full bg-slate-300" />
        </span>
        <span className="truncate">{title}</span>
      </div>
      {children}
    </div>
  );
}

function PayButton({ phase, label }: { phase: number; label: string }) {
  const pressing = phase === 1;
  const busy = phase === 2;
  const paid = phase >= 3;
  return (
    <div
      className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium text-white transition-all duration-300 ${
        paid ? "bg-paid-600" : "bg-ink"
      } ${pressing ? "scale-[0.97] ring-4 ring-signal-200" : ""}`}
    >
      {paid ? "Paid" : busy ? "Sign once in your wallet…" : label}
    </div>
  );
}

function StoreScene({ phase }: { phase: number }) {
  return (
    <Frame title="yourstore.com/checkout">
      <div className="space-y-4 p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-slate-600">Linen shirt, size M</span>
          <span className="font-medium tabular-nums">$25.00</span>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="flex items-center gap-3 px-3 py-2.5 text-slate-500">
            <span className="h-4 w-4 rounded-full border border-slate-300" />
            Bank transfer
          </div>
          <div className="flex items-center gap-3 border-t border-slate-200 bg-signal-50 px-3 py-2.5 font-medium">
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-ink">
              <span className="h-2 w-2 rounded-full bg-ink" />
            </span>
            Pay with tUSD8 (DualPay)
          </div>
        </div>
        <PayButton phase={phase} label="Place order" />
      </div>
    </Frame>
  );
}

function SiteScene({ phase }: { phase: number }) {
  return (
    <div className="grid w-full gap-3 sm:grid-cols-[1.2fr_0.8fr]">
      <div className="overflow-hidden rounded-none bg-ink">
        <p className="border-b border-white/10 px-4 py-2.5 text-xs text-slate-400">your-server.ts</p>
        <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-slate-200">
          <code>
            {"const invoice = await dualpay\n  .createInvoice({\n    amount: "}
            <span className="text-paid-300">&quot;25.00&quot;</span>
            {",\n    description: "}
            <span className="text-paid-300">&quot;Order 1001&quot;</span>
            {",\n  });\n\nredirect(invoice.checkout_url);"}
          </code>
        </pre>
      </div>
      <Frame title="yoursite.com/cart">
        <div className="space-y-3 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-600">Order 1001</span>
            <span className="font-medium tabular-nums">25.00</span>
          </div>
          <PayButton phase={phase} label="Pay with tUSD8" />
        </div>
      </Frame>
    </div>
  );
}

function LinkScene({ phase }: { phase: number }) {
  return (
    <div className="grid w-full items-center gap-4 sm:grid-cols-[1fr_auto]">
      <div className="space-y-2">
        <p className="ml-auto w-fit max-w-[18rem] rounded-2xl rounded-br-md bg-signal-600 px-4 py-2.5 text-sm text-white">
          Here is the link for the two tickets. It stays open for 30 minutes.
        </p>
        <p className="ml-auto w-fit max-w-[18rem] rounded-2xl rounded-br-md bg-signal-600 px-4 py-2.5 font-mono text-[12px] break-all text-white underline decoration-white/50">
          dualpay.example/pay/inv_c84ace72…
        </p>
        <p
          className={`w-fit rounded-2xl rounded-bl-md bg-slate-100 px-4 py-2.5 text-sm transition-opacity duration-300 ${
            phase >= 3 ? "opacity-100" : "opacity-0"
          }`}
        >
          Done, paid from my wallet.
        </p>
      </div>
      <div className="mx-auto space-y-2 text-center">
        <QrMark />
        <p className={`text-xs font-medium transition-colors duration-300 ${phase >= 1 && phase < 3 ? "text-signal-700" : "text-slate-500"}`}>
          {phase >= 3 ? "Paid" : phase >= 1 ? "Scanned, paying…" : "Or scan in person"}
        </p>
      </div>
    </div>
  );
}

/** A stand-in for a QR code: the three finder squares and a scatter of modules. Decorative only. */
function QrMark() {
  const on = new Set([3, 5, 10, 12, 17, 19, 21, 23, 24, 26, 29, 31, 33, 36, 38, 40, 45, 47]);
  return (
    <div className="relative h-28 w-28 rounded-xl border border-slate-200 bg-white p-2">
      <div className="grid h-full w-full grid-cols-7 grid-rows-7 gap-[3px]">
        {Array.from({ length: 49 }, (_, i) => {
          const r = Math.floor(i / 7);
          const c = i % 7;
          const finder = (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
          return <span key={i} className={finder || on.has(i) ? "bg-ink" : "bg-transparent"} />;
        })}
      </div>
    </div>
  );
}

function AgentScene({ phase }: { phase: number }) {
  const lines = [
    { from: 0, text: "GET /v1/invoices/inv_7c1e…/pay", tone: "text-slate-200" },
    { from: 0, text: "← 402 Payment Required  3.00 tUSD8", tone: "text-agent-300" },
    { from: 1, text: "wallet limits: 5.00 per payment, 20.00 per day", tone: "text-slate-400" },
    { from: 1, text: "✓ within limits, signing", tone: "text-paid-300" },
    { from: 2, text: "GET …/pay  PAYMENT-SIGNATURE: …", tone: "text-slate-200" },
    { from: 3, text: "← 200 OK  receipt, tx 0x4152…7c44", tone: "font-semibold text-paid-300" },
  ];
  return (
    <div className="w-full overflow-hidden rounded-none bg-ink">
      <p className="border-b border-white/10 px-4 py-2.5 text-xs text-slate-400">An agent paying for order 1002</p>
      <div className="min-h-[11.5rem] space-y-1.5 overflow-x-auto p-4 font-mono text-[12px] leading-relaxed">
        {lines.map((l) => (
          <p key={l.text} className={`whitespace-pre transition-opacity duration-300 ${l.tone} ${phase >= l.from ? "opacity-100" : "opacity-0"}`}>
            {l.text}
          </p>
        ))}
      </div>
    </div>
  );
}
