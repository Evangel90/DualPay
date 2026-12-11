import Link from "next/link";
import type { ReactNode } from "react";
import { MarketScene } from "@/components/site/MarketScene";
import { WorksWithStrip } from "@/components/site/WorksWith";
import { EXPLORER_URL } from "@/lib/chain";

// Contract addresses come from the server's environment, so the page is rendered per request.
export const dynamic = "force-dynamic";

const TOKEN = process.env.TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";

/*
 * One visual rule runs through the page: round things are people, square things are AI agents. It comes from the
 * logo (a circle and a square in one tile) and replaces colour-coding the two kinds of payer.
 */

const promises = [
  ["The exact amount", "The contract refuses an invoice whose amount or merchant was changed."],
  ["Straight to your address", "Money moves from the payer to you in one transaction. DualPay never holds it."],
  ["Paid means confirmed", "An order counts as paid only after the chain confirms the payment."],
];

const faqs = [
  {
    q: "What is tUSD8?",
    a: "The test dollar token on the QDay Aevum testnet. One tUSD8 stands for one US dollar.",
  },
  {
    q: "What does a customer need to pay?",
    a: "A browser wallet such as MetaMask that holds tUSD8. They sign once and DualPay pays the gas.",
  },
  {
    q: "How do I stop an agent overspending?",
    a: "Give it an agent wallet. You set the most it can pay at once and per day, and which merchants it may pay. The wallet contract refuses anything else.",
  },
  {
    q: "Is it live on mainnet?",
    a: "No. DualPay runs on the QDay Aevum testnet with test tokens, and its contracts have not been audited.",
  },
];

/* Building blocks ------------------------------------------------------------------------------------------------ */

function Band({ id, className = "", children }: Readonly<{ id?: string; className?: string; children: ReactNode }>) {
  return (
    <section id={id} className={`scroll-mt-20 ${className}`}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}

/** The two payers as shapes: a circle for a person, a square for an agent. */
function Shape({ kind, className = "" }: Readonly<{ kind: "person" | "agent"; className?: string }>) {
  return <span aria-hidden className={`inline-block shrink-0 bg-current ${kind === "person" ? "rounded-full" : "rounded-[12%]"} ${className}`} />;
}

/* Page ----------------------------------------------------------------------------------------------------------- */

export default function Home() {
  // The deployed contracts on this network; DualPay's own are listed once they are configured.
  const contracts = [
    { name: "DualPayRouter", note: "Settles and refunds invoices", address: process.env.ROUTER_ADDRESS },
    { name: "AgentWalletFactory", note: "Creates agent wallets with spending limits", address: process.env.AGENT_WALLET_FACTORY_ADDRESS },
    { name: "tUSD8", note: "QDay's test dollar token", address: TOKEN },
  ].flatMap((c) => (c.address ? [{ ...c, address: c.address }] : []));
  const deployed = Boolean(process.env.ROUTER_ADDRESS);
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  return (
    <main className="overflow-x-clip">
      {/* Hero: the promise, then the four places a payment can come from, all ending in the same receipt. */}
      <section id="hero" className="on-dark relative isolate -mt-[4.5rem] overflow-hidden bg-signal-600 pt-[4.5rem] text-white lg:flex lg:min-h-[calc(100svh-5.75rem)] lg:flex-col lg:justify-center">
        {/* A street where people and agents do business, the full width of the hero, standing on its bottom edge. */}
        <MarketScene className="absolute bottom-0 left-1/2 -z-10 w-[max(100vw,64rem)] -translate-x-1/2" />
        {/* The hero fills the first screen, less the height of the logo strip, which shows along the bottom at load. */}
        <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-52 sm:px-6 lg:pt-[1svh] lg:pb-[30svh]">
          <h1 className="hero-in font-display text-[2.9rem] leading-[0.95] font-semibold tracking-[-0.035em] sm:text-7xl lg:text-[clamp(3.75rem,9.5svh,6.25rem)]">
            Checkout for{" "}
            <span className="whitespace-nowrap">
              humans <Shape kind="person" className="h-[0.62em] w-[0.62em]" />
            </span>{" "}
            <br className="hidden lg:block" />
            and{" "}
            <span className="whitespace-nowrap">
              AI agents <Shape kind="agent" className="h-[0.62em] w-[0.62em]" />
            </span>
          </h1>
          <div className="hero-in mt-6 grid gap-6 lg:mt-[2svh] lg:grid-cols-[1.2fr_0.8fr] lg:items-center" style={{ ["--d" as string]: "120ms" }}>
            <p className="max-w-2xl text-xl leading-relaxed text-white/85">
              Get paid in tUSD8 wherever you sell. The money goes straight to you.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
              <Link href="/signup" className="pill-light sm:px-7">
                Create an account
              </Link>
              <Link href="/guides" className="pill-outline-dark sm:px-7">
                Read the guides
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Works with: the stores it plugs into and the agents that can pay through it. */}
      <section aria-label="Works with" className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col justify-center px-4 py-4 sm:px-6 lg:h-[5.75rem] lg:py-0">
          <WorksWithStrip />
          <p className="mt-1 text-center text-xs text-slate-500">Compatibility, not partnership.</p>
        </div>
      </section>

      {/* Two kinds of customer: round for people, square for agents. */}
      <Band className="bg-canvas py-20 sm:py-28">
        <h2 className="display-2 max-w-3xl [text-wrap:balance]">Two kinds of customer. One invoice.</h2>
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <article id="humans" className="scroll-mt-24 space-y-8 rounded-[2.5rem] bg-white p-7 shadow-card sm:p-10">
            <div className="space-y-4">
              <Shape kind="person" className="h-10 w-10 text-signal-600" />
              <h3 className="display-3">People pay on a checkout page.</h3>
              <p className="text-slate-600">They connect a wallet and sign once. No gas needed.</p>
            </div>
            <div aria-hidden className="mx-auto max-w-sm overflow-hidden rounded-3xl border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 text-sm">
                <span className="font-semibold">Merchant Store</span>
                <span className="text-slate-500 tabular-nums">Open for 14:52</span>
              </div>
              <div className="space-y-4 p-5">
                <p className="font-display text-5xl font-semibold tracking-[-0.04em] tabular-nums">
                  25.00 <span className="text-lg font-medium tracking-normal text-slate-500">tUSD8</span>
                </p>
                <div className="rounded-xl bg-ink py-3 text-center text-sm font-medium text-white">Pay 25.00 tUSD8</div>
                <p className="text-center text-xs text-slate-500">One signature. No gas needed.</p>
              </div>
            </div>
          </article>

          <article id="agents" className="on-dark scroll-mt-24 space-y-8 rounded-none bg-ink p-7 text-white sm:p-10">
            <div className="space-y-4">
              <Shape kind="agent" className="h-10 w-10 text-agent-400" />
              <h3 className="display-3">Agents pay a URL.</h3>
              <p className="text-slate-400">The URL says what to pay. The agent answers with a signed payment, within limits you set.</p>
            </div>
            <div className="overflow-x-auto border border-white/15 bg-black/30 p-5 font-mono text-[13px] leading-relaxed">
              <p className="text-slate-300">GET /v1/invoices/inv_7c1e…/pay</p>
              <p className="text-agent-300">← 402 Payment Required</p>
              <p className="pl-4 text-slate-500">amount 3.00 tUSD8, pay to 0x3C44…93BC</p>
              <p className="mt-3 text-slate-300">GET /v1/invoices/inv_7c1e…/pay</p>
              <p className="pl-4 text-slate-500">PAYMENT-SIGNATURE: signed by the agent</p>
              <p className="font-semibold text-paid-300">← 200 OK, with a receipt</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-slate-400">Connect an agent in one line:</p>
              <div className="overflow-x-auto border border-agent-400/40 bg-black/30 px-5 py-3 font-mono text-[13px] leading-relaxed">
                <p className="text-slate-500 select-none"># MCP server, for Claude and other agents</p>
                <p className="whitespace-nowrap">
                  <span className="text-slate-500 select-none">$ </span>
                  <span className="text-agent-300">npx -y @dual-pay/mcp</span>
                </p>
                <p className="mt-2 text-slate-500 select-none"># or pay from your own code</p>
                <p className="whitespace-nowrap">
                  <span className="text-slate-500 select-none">$ </span>
                  <span className="text-agent-300">npm install @dual-pay/sdk</span>
                </p>
              </div>
            </div>
            <p className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/guides/ai-agents" className="font-medium underline decoration-agent-400 decoration-2 underline-offset-4">
                Connect your agent
              </Link>
              <Link href="/guides/agent-wallets" className="font-medium underline decoration-agent-400 decoration-2 underline-offset-4">
                Set spending limits for an agent
              </Link>
            </p>
          </article>
        </div>
      </Band>

      {/* How the money moves */}
      <Band id="how" className="bg-white py-20 sm:py-28">
        <h2 className="display-2 max-w-3xl [text-wrap:balance]">From their wallet to yours, with nothing in between.</h2>
        <div aria-hidden className="mt-14 grid items-center gap-3 text-center sm:grid-cols-[1fr_auto_1.2fr_auto_1fr]">
          <div className="rounded-[2rem] border border-slate-200 p-6">
            <p className="flex items-center justify-center gap-2 text-signal-600">
              <Shape kind="person" className="h-5 w-5" />
              <Shape kind="agent" className="h-5 w-5 text-agent-500" />
            </p>
            <p className="mt-3 font-semibold">Your customer</p>
            <p className="text-sm text-slate-500">A person or an agent</p>
          </div>
          <Arrow />
          <div className="bg-signal-600 p-6 text-white">
            <p className="font-semibold">DualPay contract</p>
            <p className="mt-1 text-sm text-white/80">Checks the invoice, moves the exact amount, keeps nothing</p>
          </div>
          <Arrow />
          <div className="rounded-[2rem] bg-paid-600 p-6 text-white">
            <p className="font-display text-3xl font-semibold tracking-[-0.03em]">tUSD8</p>
            <p className="mt-1 font-semibold">Your address</p>
          </div>
        </div>
        <p className="sr-only">
          A payment goes from your customer, through the DualPay contract, to your address in one transaction. The contract keeps
          nothing.
        </p>
        <dl className="mt-14 grid gap-x-10 sm:grid-cols-3">
          {promises.map(([term, detail]) => (
            <div key={term} className="border-t-2 border-ink py-5">
              <dt className="text-lg font-semibold tracking-tight">{term}</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-slate-600">{detail}</dd>
            </div>
          ))}
        </dl>
      </Band>

      {/* For developers */}
      <Band id="developers" className="bg-canvas py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
          <div className="space-y-6">
            <h2 className="display-2 [text-wrap:balance]">One request to take a payment.</h2>
            <p className="max-w-md text-lg leading-relaxed text-slate-600">
              The reply holds a checkout page for people and a pay URL for agents.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/docs" className="pill-ink">
                Read the API reference
              </Link>
              <Link href="/docs#sdk" className="pill-outline">
                TypeScript SDK
              </Link>
            </div>
          </div>
          <div className="min-w-0 bg-ink">
            <p className="border-b border-white/10 px-5 py-3 text-xs text-slate-400">Create an invoice</p>
            <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-slate-300">
              <code>
                curl {appUrl}/v1/invoices \{"\n"}
                {"  "}-H <span className="text-paid-300">&quot;Authorization: Bearer $DUALPAY_API_KEY&quot;</span> \{"\n"}
                {"  "}-H <span className="text-paid-300">&quot;Content-Type: application/json&quot;</span> \{"\n"}
                {"  "}-H <span className="text-paid-300">&quot;Idempotency-Key: order-1001&quot;</span> \{"\n"}
                {"  "}-d <span className="text-paid-300">&apos;{`{"amount": "25.00", "description": "Order 1001"}`}&apos;</span>
                {"\n\n"}
                <span className="font-semibold text-paid-400">201 Created</span>
                {"\n"}
                {`{ "id": "inv_c84ace72c2ec3c695f6bda72",`}
                {"\n"}
                {`  "status": "pending",`}
                {"\n"}
                {`  "checkout_url": "${appUrl}/pay/inv_c84a…",`}
                {"\n"}
                {`  "pay_url": "${appUrl}/v1/invoices/inv_c84a…/pay" }`}
              </code>
            </pre>
          </div>
        </div>
      </Band>

      {/* Contracts and questions */}
      <Band id="contracts" className="bg-white py-20 sm:py-28">
        <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
          <div className="space-y-6">
            <h2 className="display-3">Check it yourself</h2>
            <p className="text-slate-600">Open source. Every payment is a transaction you can look up.</p>
            <ul className="border-b border-slate-300">
              {contracts.map((c) => (
                <li key={c.name} className="space-y-1 border-t border-slate-300 py-4">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4 font-semibold">
                    {c.name} <span className="text-sm font-normal text-slate-500">{c.note}</span>
                  </p>
                  <a
                    href={`${EXPLORER_URL}/address/${c.address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="-mt-2 -mb-4 block pt-2 pb-4 font-mono text-xs break-all text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-ink"
                  >
                    {c.address}
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-sm text-slate-500">
              {!deployed && "DualPay’s own contracts are not deployed to the Aevum testnet yet, so only the token is listed. "}
              Testnet only. The contracts have not been audited.
            </p>
          </div>
          <div className="space-y-6">
            <h2 className="display-3">Questions</h2>
            <div className="border-b border-slate-300">
              {faqs.map((f, i) => (
                <details key={f.q} className="group border-t border-slate-300" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-medium tracking-tight [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-45" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                    </svg>
                  </summary>
                  <p className="pb-5 leading-relaxed text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </Band>

      {/* Closing call to action */}
      <section className="bg-agent-400 text-ink">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-20 sm:px-6 sm:py-28 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4">
            <h2 className="max-w-3xl font-display text-5xl leading-[0.98] font-semibold tracking-[-0.035em] [text-wrap:balance] sm:text-7xl">
              Take your first payment today.
            </h2>
            <p className="max-w-xl text-lg text-ink/75">Sign up with Google or a passkey, then share a payment link.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="pill-ink sm:px-8 sm:py-4 sm:text-base">
              Create an account
            </Link>
            <Link href="/guides" className="pill-outline border-ink/30 bg-transparent sm:px-8 sm:py-4 sm:text-base">
              Read the guides
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 48 24" className="mx-auto h-6 w-12 rotate-90 text-slate-400 sm:rotate-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12h42M36 4l8 8-8 8" />
    </svg>
  );
}
