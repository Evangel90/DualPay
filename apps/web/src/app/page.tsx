import Link from "next/link";
import type { ReactNode } from "react";
import { CommandLine } from "@/components/site/CommandLine";
import { AgentFlow } from "@/components/site/motion/AgentFlow";
import { CheckoutDuo } from "@/components/site/motion/CheckoutDuo";
import { InteractiveBackdrop } from "@/components/site/motion/InteractiveBackdrop";
import { ScrollReveal } from "@/components/site/ScrollReveal";
import { AGENT_BRANDS, BrandRow, STORE_BRANDS, WorksWithStrip } from "@/components/site/WorksWith";
import { EXPLORER_URL } from "@/lib/chain";

// Contract addresses come from the server's environment, so the page is rendered per request.
export const dynamic = "force-dynamic";

const TOKEN = process.env.TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";

const builtOn = ["QDay Aevum", "tUSD8", "x402", "EIP-3009", "EIP-712", "Model Context Protocol", "Passkeys"];

const facts = [
  { value: "2", label: "doors on every invoice: a checkout page for people and a pay URL for agents" },
  { value: "1", label: "signature to pay. DualPay relays it, so the payer needs no gas." },
  { value: "0", label: "funds DualPay holds. Each payment goes from the payer straight to you." },
  { value: "3", label: "limits the chain enforces on an agent: per payment, per day and which merchants" },
];

const methods = [
  { name: "One signature", body: "The customer signs once and DualPay relays it. No gas, no approval transaction." },
  { name: "Approve and pay", body: "Or they send it from their own wallet in two transactions." },
  { name: "Scan to pay", body: "A QR code and wallet links hand the page to a phone." },
  { name: "Receipt and return", body: "A receipt with the transaction link, then back to your site." },
];

const steps = [
  { title: "Create an invoice", body: "From the dashboard, your store plugin or one API call. You set the amount and how long it stays open.", code: "POST /v1/invoices" },
  { title: "Share either door", body: "Every invoice has a checkout page for people and a pay URL for agents. Both lead to the same invoice.", code: "checkout_url · pay_url" },
  { title: "They pay", body: "A person signs once in their wallet. An agent answers the 402 with a signed payment.", code: "sign · 402 → 200" },
  { title: "You are paid and told", body: "tUSD8 lands at your address in that transaction. Your dashboard updates and your server gets a signed webhook.", code: "invoice.paid" },
];

const guarantees = [
  { icon: "equal", title: "The exact amount", body: "DualPay signs each invoice. The contract refuses one whose amount, merchant or expiry was changed." },
  { icon: "arrow", title: "Straight to your address", body: "Funds move from the payer to you inside one transaction. DualPay never holds them." },
  { icon: "shield", title: "Agent limits on-chain", body: "A cap per payment, a daily limit and a merchant allowlist. The wallet contract enforces them, not our server." },
  { icon: "receipt", title: "Paid once, never twice", body: "An invoice settles once. A payer's signature works for that one invoice and nothing else." },
  { icon: "blocks", title: "Paid means confirmed", body: "An invoice counts as paid only after the chain confirms it. Never on a browser's word." },
  { icon: "check", title: "Refunds go back to the payer", body: "Refund all or part of a payment. It can only return to the address that paid, up to what they paid." },
];

const integrations = [
  { name: "Shopify app", body: "Adds a pay link to orders that choose tUSD8, and marks them paid.", href: "/guides/shopify", tag: "Stores" },
  { name: "WooCommerce plugin", body: "A payment method for classic and block checkouts, with refunds.", href: "/guides/woocommerce", tag: "Stores" },
  { name: "Payment links", body: "Create a link in the dashboard and share it. No code needed.", href: "/guides/payment-links", tag: "No code" },
  { name: "AI agents", body: "Let an agent pay invoices from a wallet with spending limits.", href: "/guides/ai-agents", tag: "Agents" },
  { name: "REST API", body: "Create invoices from any backend. Retries are safe.", href: "/docs#quickstart", tag: "Developers" },
  { name: "Webhooks", body: "Know the moment an invoice is paid. Signed, and retried for over an hour.", href: "/docs#webhooks", tag: "Developers" },
];

const faqs = [
  {
    q: "What do customers pay with?",
    a: "tUSD8, the test dollar token on QDay Aevum. A person pays from a browser wallet such as MetaMask. An agent pays from its own key or from an agent wallet contract.",
  },
  {
    q: "Does the customer need gas?",
    a: "Not with the one-signature option. The customer signs an authorization and DualPay submits the transaction and pays the gas. If they prefer, they can send the payment from their own wallet instead.",
  },
  {
    q: "Does DualPay hold my money?",
    a: "Never. Each payment goes from the payer to your payout address inside one transaction. DualPay's contract keeps no balance and its server cannot move funds.",
  },
  {
    q: "How does an AI agent pay?",
    a: "The agent requests the invoice's pay URL and gets 402 Payment Required with the amount, token and merchant. It retries with a signed payment and gets a receipt. The SDK and the MCP server do this for it.",
  },
  {
    q: "How do I stop an agent overspending?",
    a: "Give it an agent wallet. You set a cap per payment, a limit per 24 hours, the merchants it may pay and an expiry date. The wallet contract refuses anything outside those, and you can revoke the agent at any time.",
  },
  {
    q: "How do I know an invoice is paid?",
    a: "Your dashboard updates once the chain confirms the payment, and your server gets a signed webhook. Failed webhooks are retried, and you can resend one by hand.",
  },
  {
    q: "Can I refund a payment?",
    a: "Yes, in full or in part. The refund comes from your payout address and can only go back to the address that paid.",
  },
  {
    q: "Does it work with my store?",
    a: "There is a WooCommerce plugin and a Shopify app. On Shopify it works as a manual payment method with a pay link, because Shopify only lets approved partners add a payment method to checkout itself.",
  },
  {
    q: "Is it live on mainnet?",
    a: "No. DualPay runs on the QDay Aevum testnet with test tokens, and the contracts have not been audited.",
  },
];

/* Building blocks ------------------------------------------------------------------------------------------------ */

function Section({
  id,
  tone = "white",
  className = "",
  children,
  backdrop,
}: Readonly<{ id?: string; tone?: "white" | "canvas" | "dark"; className?: string; children: ReactNode; backdrop?: ReactNode }>) {
  const bg = { white: "bg-white", canvas: "bg-canvas", dark: "on-dark bg-ink text-white" }[tone];
  return (
    <section id={id} className={`${bg} relative isolate scroll-mt-16 overflow-hidden`}>
      {backdrop}
      <div className={`mx-auto max-w-7xl px-4 sm:px-6 ${className}`}>{children}</div>
    </section>
  );
}

type Tone = "ink" | "signal" | "agent" | "light";

function Eyebrow({ children, tone = "ink" }: Readonly<{ children: ReactNode; tone?: Tone }>) {
  const color = { ink: "text-slate-500", signal: "text-signal-700", agent: "text-agent-300", light: "text-slate-400" }[tone];
  return <p className={`eyebrow ${color}`}>{children}</p>;
}

function Heading({
  eyebrow,
  title,
  body,
  center = false,
  dark = false,
  eyebrowTone,
}: Readonly<{ eyebrow: string; title: ReactNode; body?: ReactNode; center?: boolean; dark?: boolean; eyebrowTone?: Tone }>) {
  return (
    <div className={`reveal-group max-w-3xl space-y-5 ${center ? "mx-auto text-center" : ""}`}>
      <Eyebrow tone={eyebrowTone ?? (dark ? "light" : "ink")}>{eyebrow}</Eyebrow>
      <h2 className="display-2 [text-wrap:balance]">{title}</h2>
      {body && <p className={`text-lg leading-relaxed sm:text-xl ${dark ? "text-slate-400" : "text-slate-600"}`}>{body}</p>}
    </div>
  );
}

function Icon({ name, className = "h-5 w-5" }: Readonly<{ name: string; className?: string }>) {
  const paths: Record<string, string> = {
    equal: "M5 9h14M5 15h14",
    shield: "M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z",
    receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
    arrow: "M4 12h15M13 6l6 6-6 6",
    blocks: "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7z",
    check: "M8.5 12.5l2.5 2.5 5-5.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
    person: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c.8-3.6 3.6-6 7-6s6.2 2.4 7 6",
    bot: "M12 4v3M7 7h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9.5 12.5h.01M14.5 12.5h.01M9.5 16h5",
    tick: "M5 12.5l4.5 4.5L19 7.5",
  };
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

function ArrowLink({ href, children, dark = false }: Readonly<{ href: string; children: ReactNode; dark?: boolean }>) {
  return (
    <Link href={href} className={`group inline-flex items-center gap-1.5 font-medium ${dark ? "text-white" : "text-ink"}`}>
      <span className="underline decoration-transparent decoration-2 underline-offset-4 transition-colors group-hover:decoration-signal-500">{children}</span>
      <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  );
}

/** A still of the hosted checkout page, drawn in HTML so it stays sharp and matches the real page's wording. */
function CheckoutStill() {
  return (
    <div aria-hidden className="overflow-hidden rounded-3xl border border-slate-200 bg-white text-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <span className="font-semibold tracking-tight">Merchant Store</span>
        <span className="rounded-full bg-agent-50 px-2.5 py-1 font-mono text-[11px] text-agent-800 ring-1 ring-agent-200 ring-inset">Expires in 14:52</span>
      </div>
      <div className="space-y-5 p-5">
        <div>
          <p className="text-slate-500">Order 1001</p>
          <p className="mt-1 text-4xl font-semibold tracking-[-0.04em]">
            25.00 <span className="text-lg font-medium text-slate-500">tUSD8</span>
          </p>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-canvas px-4 py-3">
          <span className="text-slate-500">Wallet</span>
          <span className="flex items-center gap-2 font-mono text-[13px]">
            <span className="h-2 w-2 rounded-full bg-paid-500" />
            0x7099…79C8
          </span>
        </div>
        <div className="rounded-xl bg-ink py-3 text-center font-medium text-white">Pay 25.00 tUSD8</div>
        <p className="text-center text-xs text-slate-500">One signature. No gas needed.</p>
        <div className="flex items-center gap-4 border-t border-slate-200 pt-5">
          <div className="grid h-16 w-16 shrink-0 grid-cols-5 gap-0.5 rounded-lg border border-slate-200 p-1.5">
            {Array.from({ length: 25 }, (_, i) => (
              <span key={i} className={[0, 1, 3, 4, 5, 9, 12, 15, 19, 20, 21, 23, 24, 7, 17].includes(i) ? "bg-ink" : "bg-slate-200"} />
            ))}
          </div>
          <p className="text-[13px] leading-relaxed text-slate-600">On a phone? Scan to open this page in your wallet app.</p>
        </div>
      </div>
    </div>
  );
}

/* Page ----------------------------------------------------------------------------------------------------------- */

export default function Home() {
  // The deployed contracts on this network; none are listed until they are configured.
  const contracts = [
    { name: "DualPayRouter", note: "Settles and refunds invoices", address: process.env.ROUTER_ADDRESS },
    { name: "AgentWalletFactory", note: "Creates agent wallets with spending limits", address: process.env.AGENT_WALLET_FACTORY_ADDRESS },
    { name: "tUSD8", note: "QDay's test dollar token, 6 decimals", address: TOKEN },
  ].flatMap((c) => (c.address ? [{ ...c, address: c.address }] : []));
  const deployed = Boolean(process.env.ROUTER_ADDRESS);
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  return (
    <main className="overflow-x-clip">
      <ScrollReveal />
      {/* Hero */}
      <section id="hero" className="on-dark relative isolate -mt-[4.5rem] overflow-hidden bg-ink pt-[4.5rem] text-white">
        <InteractiveBackdrop />
        <div className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-24">
          <div className="mx-auto max-w-6xl space-y-7 text-center sm:space-y-9">
            <div aria-hidden className="h-8" />
            <h1 className="hero-in display-1 text-[3.1rem] [text-wrap:balance] sm:text-[5rem] lg:text-[6.5rem]" style={{ ["--d" as string]: "90ms" }}>
              One invoice. Paid by <span className="text-signal-400">people</span> or <span className="text-agent-300">AI&nbsp;agents</span>.
            </h1>
            <p className="hero-in mx-auto max-w-3xl text-lg leading-relaxed text-slate-300 sm:text-2xl" style={{ ["--d" as string]: "180ms" }}>
              People pay on a checkout page with one signature. AI agents pay the same invoice over HTTP 402. You get the
              exact amount in tUSD8, straight to your address.
            </p>
            <div style={{ ["--d" as string]: "270ms" }} className="hero-in flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="pill-signal sm:px-8 sm:py-4 sm:text-base">
                Start selling <span aria-hidden>→</span>
              </Link>
              <Link href="/guides" className="pill-outline-dark sm:px-8 sm:py-4 sm:text-base">
                See the guides
              </Link>
            </div>
          </div>

          {/* The headline, acted out: a person and an agent each pay an invoice, and both land as exact tUSD8. */}
          <div className="hero-in mx-auto mt-14 max-w-6xl sm:mt-20" style={{ ["--d" as string]: "420ms" }}>
            <div className="rounded-4xl border border-white/10 bg-white/[0.03] p-3 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)] backdrop-blur-sm sm:p-6 lg:p-8">
              <CheckoutDuo />
            </div>
          </div>
        </div>
      </section>

      {/* Works with */}
      <section aria-label="Works with" className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <WorksWithStrip />
          <p className="mt-4 text-center text-xs text-slate-500">
            Compatibility, not partnership. DualPay makes its own Shopify app and WooCommerce plugin, and its MCP server runs in any
            agent that supports local MCP servers.
          </p>
        </div>
      </section>

      {/* Facts */}
      <Section className="py-16 sm:py-20">
        <dl className="reveal-group grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label} className="space-y-3 border-l-2 border-slate-200 pl-5">
              <dt className="sr-only">{f.label}</dt>
              <dd className="text-5xl font-semibold tracking-[-0.05em] sm:text-6xl">{f.value}</dd>
              <dd className="max-w-[16rem] text-sm leading-relaxed text-slate-600">{f.label}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-16 border-t border-slate-200 pt-8">
          <p className="mb-5 text-center text-sm text-slate-500">Built on QDay Aevum and open standards</p>
          <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3">
            {builtOn.map((b) => (
              <li key={b} className="text-lg font-semibold tracking-tight text-slate-400">
                {b}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* Two kinds of customer */}
      <Section tone="canvas" className="py-20 sm:py-28">
        <Heading
          center
          eyebrow="Two kinds of customer"
          title="Sell to people and AI agents."
          body="Shoppers pay from a wallet on a checkout page. Agents pay from code. Either way it is one invoice, one status and one webhook."
        />
        <div className="mt-14 grid gap-4 lg:grid-cols-2">
          <article style={{ ["--i" as string]: 0 }} className="reveal flex flex-col overflow-hidden rounded-4xl border border-slate-200 bg-white shadow-card">
            <div className="space-y-5 p-7 sm:p-10">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-signal-500 text-white">
                <Icon name="person" />
              </span>
              <Eyebrow tone="signal">People</Eyebrow>
              <h3 className="display-3">A checkout page for people.</h3>
              <p className="text-slate-600">Customers connect a wallet and sign once. They need no gas and no second transaction.</p>
              <BrandRow label="Plugs into" brands={STORE_BRANDS} />
              <ArrowLink href="#humans">See the checkout</ArrowLink>
            </div>
            <div aria-hidden className="flex flex-1 flex-col justify-center border-t border-slate-200 bg-canvas p-5 sm:p-8">
              <div className="mx-auto w-full max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-white text-sm shadow-card">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-600">Order 1001</span>
                  <span className="font-semibold tabular-nums">25.00 tUSD8</span>
                </div>
                <div className="flex items-center gap-3 border-t border-slate-200 bg-signal-50/70 px-4 py-3">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full border border-ink">
                    <span className="h-2 w-2 rounded-full bg-ink" />
                  </span>
                  <span className="font-medium">One signature, no gas</span>
                </div>
                <div className="flex items-center gap-3 border-t border-slate-200 px-4 py-3">
                  <span className="h-4 w-4 rounded-full border border-slate-300" />
                  <span className="text-slate-600">Approve and pay from wallet</span>
                </div>
                <div className="border-t border-slate-200 p-3">
                  <div className="rounded-lg bg-ink py-2.5 text-center font-medium text-white">Pay 25.00 tUSD8</div>
                </div>
              </div>
            </div>
          </article>

          <article style={{ ["--i" as string]: 1 }} className="on-dark reveal flex flex-col overflow-hidden rounded-4xl bg-ink text-white shadow-card">
            <div className="space-y-5 p-7 sm:p-10">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-agent-400 text-ink">
                <Icon name="bot" />
              </span>
              <Eyebrow tone="agent">AI agents</Eyebrow>
              <h3 className="display-3">A pay URL for software.</h3>
              <p className="text-slate-400">Agents pay over HTTP 402 in the x402 format. No pop-ups, no gas, and limits the chain enforces.</p>
              <BrandRow label="Runs in" brands={AGENT_BRANDS} dark />
              <ArrowLink href="#agents" dark>
                See agent payments
              </ArrowLink>
            </div>
            <div aria-hidden className="flex flex-1 flex-col justify-center border-t border-white/10 bg-white/[0.03] p-5 sm:p-8">
              <div className="mx-auto w-full max-w-sm space-y-1.5 overflow-hidden rounded-xl border border-white/10 bg-slate-900 p-4 font-mono text-[12.5px]">
                <p className="text-slate-500">task: pay the invoice for order 1002</p>
                <p className="text-slate-300">GET /v1/invoices/inv_7c1e…/pay</p>
                <p className="text-agent-300">← 402 Payment Required · 3.00 tUSD8</p>
                <p className="text-slate-300">sign PayIntent · AgentWallet</p>
                <p className="pl-4 text-paid-300">✓ cap 5.00 / payment · 20.00 / day</p>
                <p className="text-slate-300">GET …/pay  PAYMENT-SIGNATURE</p>
                <p className="font-semibold text-paid-300">← 200 OK · receipt</p>
              </div>
            </div>
          </article>
        </div>
      </Section>

      {/* People: the checkout */}
      <Section id="humans" className="grid items-center gap-14 py-20 sm:py-28 lg:grid-cols-[1fr_0.9fr]">
        <div className="space-y-8">
          <Heading
            eyebrow="Hosted checkout"
            eyebrowTone="signal"
            title="A checkout people finish."
            body="Share a link or QR code, or send shoppers from your store. The page shows who they are paying, how much and how long the invoice stays open."
          />
          <ul className="reveal overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {methods.map((m, i) => (
              <li key={m.name} className={`flex items-start gap-4 px-5 py-4 ${i ? "border-t border-slate-200" : ""}`}>
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-signal-500" />
                <span>
                  <span className="font-medium">{m.name}.</span> <span className="text-slate-600">{m.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="reveal flex flex-wrap gap-x-8 gap-y-3 text-sm text-slate-600">
            <span className="flex items-center gap-2">
              <Icon name="tick" className="h-4 w-4 text-paid-600" /> No gas with one signature
            </span>
            <span className="flex items-center gap-2">
              <Icon name="tick" className="h-4 w-4 text-paid-600" /> Adds the Aevum network for them
            </span>
            <span className="flex items-center gap-2">
              <Icon name="tick" className="h-4 w-4 text-paid-600" /> Works on phones
            </span>
          </div>
        </div>
        <div className="reveal-scale relative mx-auto w-full max-w-[440px]">
          <div aria-hidden className="absolute -inset-6 -z-0 rounded-[3rem] bg-linear-to-br from-signal-100 via-canvas to-paid-100" />
          <div className="relative rounded-4xl border border-slate-200 bg-white p-3 shadow-lift sm:p-4">
            <CheckoutStill />
          </div>
        </div>
      </Section>

      {/* How it works */}
      <Section id="how" tone="canvas" className="py-20 sm:py-28">
        <Heading
          center
          eyebrow="How it works"
          title={
            <>
              <span className="block">One invoice.</span> <span className="block">Two doors.</span>
            </>
          }
          body="You create an invoice once. People and agents each get a way to pay it, and you get one result."
        />
        <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} style={{ ["--i" as string]: i }} className="reveal flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-7">
              <span className="font-mono text-sm text-slate-400">0{i + 1}</span>
              <h3 className="text-lg font-semibold tracking-tight">{s.title}</h3>
              <p className="flex-1 text-[15px] leading-relaxed text-slate-600">{s.body}</p>
              <code className="self-start rounded-lg bg-canvas px-2.5 py-1.5 font-mono text-xs text-slate-700">{s.code}</code>
            </li>
          ))}
        </ol>
      </Section>

      {/* AI agents */}
      <Section id="agents" tone="dark" className="py-20 sm:py-28" backdrop={<InteractiveBackdrop variant="agents" />}>
        <Heading
          center
          dark
          eyebrow="For AI agents"
          eyebrowTone="agent"
          title={
            <>
              Agents pay over HTTP 402. <span className="text-slate-500">The chain sets the limits.</span>
            </>
          }
          body="Every invoice has a pay URL that answers 402 with what to pay. An agent retries with a signed payment and gets a receipt."
        />

        {/* The one thing to try: ask any invoice's pay URL what it costs. */}
        <div className="reveal-scale mx-auto mt-12 max-w-3xl">
          <div className="relative">
            <div aria-hidden className="absolute -inset-px rounded-[1.4rem] bg-linear-to-r from-agent-500/60 via-agent-300/30 to-signal-500/50 opacity-60 blur-xl" />
            <CommandLine command={`curl -i ${appUrl}/v1/invoices/inv_…/pay`} size="lg" />
          </div>
          <p className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-slate-400">
            <span>Works with the SDK and the MCP server</span>
            <span aria-hidden className="hidden text-slate-600 sm:inline">
              ·
            </span>
            <span>A cap on every payment</span>
            <span aria-hidden className="hidden text-slate-600 sm:inline">
              ·
            </span>
            <ArrowLink href="/guides/ai-agents" dark>
              Setup guide
            </ArrowLink>
          </p>
        </div>

        <div className="reveal mt-16">
          <AgentFlow />
        </div>

        <div className="reveal mt-6 grid gap-8 rounded-4xl border border-white/10 bg-white/[0.03] p-7 sm:p-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div className="space-y-4">
            <p className="eyebrow text-agent-300">Spending limits</p>
            <h3 className="display-3">An agent that cannot overspend.</h3>
            <p className="text-slate-400">
              Give the agent a wallet contract instead of your key. Over the cap, over the daily limit or a merchant you did not allow:
              the contract refuses and nothing moves.
            </p>
            <ArrowLink href="/guides/agent-wallets" dark>
              Set up an agent wallet
            </ArrowLink>
          </div>
          <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-slate-900">
            <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-slate-300">
              <code>
                <span className="text-slate-500">$</span> agent-pay {"<pay_url for 8.00 tUSD8>"}
                {"\n\n"}
                <span className="font-semibold text-agent-300">402 Payment Required</span>
                {"\n"}
                {`{ "error_code": `}
                <span className="text-paid-300">&quot;spending_policy_violation&quot;</span>
                {`,\n  "policy_error": `}
                <span className="text-paid-300">&quot;OverPerPaymentCap&quot;</span>
                {` }`}
              </code>
            </pre>
          </div>
        </div>
      </Section>

      {/* Merchants: guarantees */}
      <Section id="merchants" className="py-20 sm:py-28">
        <Heading
          eyebrow="For merchants"
          eyebrowTone="signal"
          title={
            <>
              You get the exact amount. <span className="text-slate-400">The contract makes sure.</span>
            </>
          }
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {guarantees.map((g, i) => (
            <div key={g.title} style={{ ["--i" as string]: i % 3 }} className="reveal space-y-4 rounded-3xl border border-slate-200 bg-white p-7 transition-colors hover:border-slate-300">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-canvas text-ink">
                <Icon name={g.icon} />
              </span>
              <h3 className="text-lg font-semibold tracking-tight">{g.title}</h3>
              <p className="text-[15px] leading-relaxed text-slate-600">{g.body}</p>
            </div>
          ))}
        </div>
        <div className="reveal mt-4 flex flex-col justify-between gap-6 rounded-3xl bg-canvas p-7 sm:flex-row sm:items-center sm:p-8">
          <div className="space-y-1">
            <p className="text-lg font-semibold tracking-tight">No password to lose.</p>
            <p className="text-slate-600">Sign up with a passkey and the address you want to be paid at. That is all it takes.</p>
          </div>
          <Link href="/signup" className="pill-ink shrink-0">
            Create an account
          </Link>
        </div>
      </Section>

      {/* Developers */}
      <Section id="developers" tone="canvas" className="py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="space-y-8">
            <Heading
              eyebrow="Integrations"
              title="Works with how you sell."
              body="Install the WooCommerce plugin or the Shopify app, share links from the dashboard, or create invoices from your own server."
            />
            <div className="reveal flex flex-wrap items-center gap-3">
              <Link href="/guides" className="pill-ink">
                Browse the guides
              </Link>
              <Link href="/docs" className="pill-outline">
                API reference
              </Link>
            </div>
          </div>
          <div className="reveal min-w-0 self-start overflow-hidden rounded-3xl bg-ink shadow-lift">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs text-slate-500">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              </span>
              <span className="font-mono">Create an invoice</span>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-slate-300">
              <code>
                <span className="text-slate-500">$</span> curl {appUrl}/v1/invoices \{"\n"}
                {"    "}-H <span className="text-paid-300">&quot;Authorization: Bearer $DUALPAY_API_KEY&quot;</span> \{"\n"}
                {"    "}-H <span className="text-paid-300">&quot;Content-Type: application/json&quot;</span> \{"\n"}
                {"    "}-H <span className="text-paid-300">&quot;Idempotency-Key: order-1001&quot;</span> \{"\n"}
                {"    "}-d <span className="text-paid-300">&apos;{`{"amount": "25.00", "description": "Order 1001"}`}&apos;</span>
                {"\n\n"}
                <span className="font-semibold text-paid-400">201 Created</span>
                {"\n"}
                {`{ "id": "inv_c84ace72c2ec3c695f6bda72", "status": "pending",`}
                {"\n"}
                {`  "checkout_url": "${appUrl}/pay/inv_c84a…",`}
                {"\n"}
                {`  "pay_url": "${appUrl}/v1/invoices/inv_c84a…/pay" }`}
              </code>
            </pre>
          </div>
        </div>
        <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {integrations.map((i, n) => (
            <li key={i.name} className="reveal" style={{ ["--i" as string]: n % 3 }}>
              <Link href={i.href} className="group flex h-full flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-6 transition-all hover:-translate-y-0.5 hover:shadow-lift">
                <span className="flex items-center justify-between">
                  <span className="eyebrow text-slate-500">{i.tag}</span>
                  <span aria-hidden className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-ink">
                    →
                  </span>
                </span>
                <span className="block text-lg font-semibold tracking-tight">{i.name}</span>
                <span className="block text-[15px] leading-relaxed text-slate-600">{i.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      {/* Open and checkable */}
      <Section id="contracts" className="py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <Heading
            eyebrow="Open and checkable"
            title="Don’t trust us. Check."
            body="The code is open source under the MIT licence. Every payment and refund is a transaction you can look up on the QDay explorer."
          />
          <div className="reveal space-y-4">
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white">
              {contracts.map((c) => (
                <li key={c.name} className="space-y-2 p-6">
                  <p className="flex items-center justify-between gap-3 font-semibold tracking-tight">
                    {c.name}
                    <span className="text-xs font-normal text-slate-500">{c.note}</span>
                  </p>
                  <a
                    href={`${EXPLORER_URL}/address/${c.address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block font-mono text-xs break-all text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-ink"
                  >
                    {c.address}
                  </a>
                </li>
              ))}
            </ul>
            {!deployed && (
              <p className="text-sm text-slate-500">DualPay’s own contracts are not deployed to the Aevum testnet yet, so only the token is listed.</p>
            )}
            <p className="text-sm text-slate-500">Testnet only. The contracts have not been audited.</p>
          </div>
        </div>
      </Section>

      {/* FAQ */}
      <Section tone="canvas" className="grid gap-10 py-20 sm:py-28 lg:grid-cols-[0.7fr_1.3fr]">
        <div className="space-y-5">
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="display-2">Questions</h2>
          <p className="text-slate-600">
            Something else? The{" "}
            <Link href="/docs" className="font-medium text-ink underline decoration-signal-400 decoration-2 underline-offset-2">
              API reference
            </Link>{" "}
            covers the details.
          </p>
        </div>
        <div className="reveal divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white">
          {faqs.map((f, i) => (
            <details key={f.q} className="group" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 text-[17px] font-medium tracking-tight hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-transform group-open:rotate-45">
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                  </svg>
                </span>
              </summary>
              <p className="px-6 pb-6 leading-relaxed text-slate-600">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* Closing call to action */}
      <section className="on-dark relative isolate overflow-hidden bg-ink text-white">
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          <div className="ambient-a absolute -bottom-1/3 -left-[10%] h-[90%] w-[60%] bg-[radial-gradient(closest-side,rgba(59,99,255,0.3),transparent)]" />
          <div className="ambient-b absolute -top-1/3 -right-[10%] h-[90%] w-[60%] bg-[radial-gradient(closest-side,rgba(245,158,11,0.22),transparent)]" />
        </div>
        <div className="reveal-group mx-auto max-w-4xl space-y-8 px-4 py-24 text-center sm:px-6 sm:py-32">
          <h2 className="display-1 [text-wrap:balance]">Start getting paid.</h2>
          <p className="mx-auto max-w-xl text-lg text-slate-400">Sign up with a passkey and share your first invoice in minutes.</p>
          <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link href="/signup" className="pill-signal">
              Get started <span aria-hidden>→</span>
            </Link>
            <Link href="/guides" className="pill-outline-dark">
              See the guides
            </Link>
          </div>
          <p className="text-sm text-slate-500">No password. Your funds never touch DualPay.</p>
        </div>
      </section>
    </main>
  );
}
