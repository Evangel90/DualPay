import Link from "next/link";
import type { ReactNode } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { SurfaceSwitcher } from "@/components/site/SurfaceSwitcher";
import { BrandMark } from "@/components/site/WorksWith";
import { EXPLORER_URL } from "@/lib/chain";

// Contract addresses come from the server's environment, so the page is rendered per request.
export const dynamic = "force-dynamic";

const TOKEN = process.env.TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";

/*
 * One visual rule runs through the page: round things are people, square things are AI agents. It comes from the
 * logo (a circle and a square in one tile) and replaces colour-coding the two kinds of payer.
 */

const channels = [
  {
    name: "Online stores",
    body: "Install the WooCommerce plugin or the Shopify app. Customers choose tUSD8 at checkout and the order is marked paid for you.",
    links: [
      { href: "/guides/woocommerce", label: "WooCommerce guide" },
      { href: "/guides/shopify", label: "Shopify guide" },
    ],
  },
  {
    name: "Your own site",
    body: "Create an invoice with one API call and send the customer to its checkout page. Your server gets a signed message when it is paid.",
    links: [
      { href: "/docs#quickstart", label: "API quickstart" },
      { href: "/docs#webhooks", label: "Webhooks" },
    ],
  },
  {
    name: "Payment links",
    body: "Type an amount in the dashboard and share the link or its QR code. For invoices, social selling and in person. No code.",
    links: [{ href: "/guides/payment-links", label: "Payment links guide" }],
  },
  {
    name: "AI agents",
    body: "Every invoice has a second address that software can pay over HTTP 402. Agents use the SDK or the MCP server.",
    links: [
      { href: "/guides/ai-agents", label: "AI agents guide" },
      { href: "/docs#ai-agents", label: "MCP server" },
    ],
  },
];

const forPeople = [
  ["One signature", "The customer signs once. DualPay submits the payment, so they need no gas."],
  ["Or from their wallet", "They can send it themselves in two transactions if they prefer."],
  ["On a phone", "A QR code and wallet links open the same page in a wallet app."],
  ["A receipt, then back to you", "They get the transaction link and return to your site."],
];

const steps = [
  { title: "You create an invoice", body: "From your store, your server or the dashboard. It has an amount and a time limit." },
  { title: "Your customer pays it", body: "A person on the checkout page, or an agent at the pay URL. It is the same invoice either way." },
  { title: "tUSD8 lands at your address", body: "The contract checks the invoice and moves the exact amount from the payer to you in one transaction." },
  { title: "You are told", body: "The dashboard updates once the chain confirms it, and your server or store gets a signed message." },
];

const promises = [
  ["The exact amount", "DualPay signs every invoice. The contract refuses one whose amount, merchant or time limit was changed."],
  ["Straight to your address", "Money moves from the payer to you inside one transaction. DualPay never holds it and cannot move it."],
  ["Paid once", "An invoice settles once. A customer's signature is good for that invoice and nothing else."],
  ["Paid means confirmed", "An order counts as paid only after the chain confirms the payment, never on a browser's word."],
  ["Refunds return to the payer", "Refund all or part of a payment. It can only go back to the address that paid."],
  ["No fee taken", "The contract sends the whole amount to you. Nothing is deducted on the way."],
];

const faqs = [
  {
    q: "What is tUSD8?",
    a: "The test dollar token on the QDay Aevum testnet. One tUSD8 stands for one US dollar, which is why the store plugins only offer it when your prices are in USD.",
  },
  {
    q: "What does a customer need to pay?",
    a: "A browser wallet such as MetaMask that holds tUSD8. With the one-signature option they need nothing else: DualPay submits the transaction and pays the gas.",
  },
  {
    q: "Where does the money go?",
    a: "To the payout address you give when you sign up, in the same transaction the customer pays in. DualPay's contract keeps no balance.",
  },
  {
    q: "How does an AI agent pay?",
    a: "It requests the invoice's pay URL and is told the amount, the token and who to pay. It sends the request again with a signed payment and gets a receipt. The SDK and the MCP server do this for it.",
  },
  {
    q: "How do I stop an agent overspending?",
    a: "Give it an agent wallet. You set the most it can pay at once, the most it can pay in 24 hours, which merchants it may pay and when its access ends. The wallet contract refuses anything else, and you can cut the agent off at any time.",
  },
  {
    q: "Does it work with Shopify?",
    a: "Yes, as a manual payment method. The customer chooses tUSD8, gets a pay link by email and on the order page, and the app marks the order paid. Shopify only lets approved partners add a method inside its checkout itself.",
  },
  {
    q: "Can I refund a payment?",
    a: "Yes, in full or in part, from the dashboard, the API or the WooCommerce order screen. The refund comes from your payout address.",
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

function TextLink({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  return (
    <Link href={href} className="font-medium underline decoration-signal-400 decoration-2 underline-offset-4 hover:decoration-signal-600">
      {children}
    </Link>
  );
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
      <section id="hero" className="on-dark relative isolate -mt-[4.5rem] overflow-hidden bg-signal-600 pt-[4.5rem] text-white">
        <HeroBackdrop />
        <div className="mx-auto max-w-6xl px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24">
          <h1 className="hero-in font-display text-[2.9rem] leading-[0.95] font-semibold tracking-[-0.035em] sm:text-7xl lg:text-[6.25rem]">
            Checkout for{" "}
            <span className="whitespace-nowrap">
              humans <Shape kind="person" className="h-[0.62em] w-[0.62em]" />
            </span>{" "}
            and{" "}
            <span className="whitespace-nowrap">
              AI agents <Shape kind="agent" className="h-[0.62em] w-[0.62em]" />
            </span>
          </h1>
          <div className="hero-in mt-8 grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end" style={{ ["--d" as string]: "120ms" }}>
            <p className="max-w-2xl text-xl leading-relaxed text-white/85 sm:text-2xl">
              Get paid in tUSD8 wherever you sell: your online store, your own site, a payment link, or an address that software
              can pay. The money goes straight to you.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
              <Link href="/signup" className="pill-light sm:px-8 sm:py-4 sm:text-base">
                Create an account
              </Link>
              <Link href="/guides" className="pill-outline-dark sm:px-8 sm:py-4 sm:text-base">
                Read the guides
              </Link>
            </div>
          </div>
          <div className="hero-in mt-14 sm:mt-20" style={{ ["--d" as string]: "260ms" }}>
            <SurfaceSwitcher />
          </div>
        </div>
      </section>

      {/* Where you sell */}
      <Band id="sell" className="bg-white py-20 sm:py-28">
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            <h2 className="display-2 [text-wrap:balance]">Get paid wherever you sell.</h2>
            <p className="max-w-md text-lg leading-relaxed text-slate-600">
              One account covers all of them. Every payment shows up in the same dashboard and arrives at the same address.
            </p>
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-slate-500">
              <li className="flex items-center gap-2 font-medium">
                <BrandMark icon="woocommerce" /> WooCommerce
              </li>
              <li className="flex items-center gap-2 font-medium">
                <BrandMark icon="shopify" /> Shopify
              </li>
            </ul>
            <p className="max-w-md text-xs text-slate-500">
              DualPay makes its own plugin and app for these stores. It is not a partner of either company.
            </p>
          </div>
          <ul className="border-b border-slate-200">
            {channels.map((c) => (
              <li key={c.name} className="grid gap-x-8 gap-y-2 border-t border-slate-200 py-7 sm:grid-cols-[11rem_1fr]">
                <h3 className="font-display text-2xl font-semibold tracking-[-0.02em]">{c.name}</h3>
                <div className="space-y-3">
                  <p className="text-[17px] leading-relaxed text-slate-600">{c.body}</p>
                  <p className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
                    {c.links.map((l) => (
                      <TextLink key={l.href} href={l.href}>
                        {l.label}
                      </TextLink>
                    ))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Band>

      {/* Two kinds of customer: round for people, square for agents. */}
      <Band className="bg-canvas py-20 sm:py-28">
        <h2 className="display-2 max-w-3xl [text-wrap:balance]">Two kinds of customer. One invoice.</h2>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-600">
          Each invoice can be paid by a person or by software. You see one status and get one message when it is paid, whoever
          paid it.
        </p>
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <article id="humans" className="scroll-mt-24 space-y-8 rounded-[2.5rem] bg-white p-7 shadow-card sm:p-10">
            <div className="space-y-4">
              <Shape kind="person" className="h-10 w-10 text-signal-600" />
              <h3 className="display-3">People pay on a checkout page.</h3>
              <p className="text-slate-600">It shows who they are paying, how much, and how long the invoice stays open.</p>
            </div>
            <dl>
              {forPeople.map(([term, detail]) => (
                <div key={term} className="grid gap-x-6 gap-y-1 border-t border-slate-200 py-4 sm:grid-cols-[11rem_1fr]">
                  <dt className="font-medium">{term}</dt>
                  <dd className="text-slate-600">{detail}</dd>
                </div>
              ))}
            </dl>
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
              <p className="text-slate-400">
                The URL answers with what to pay. The agent sends the request again with a signed payment and gets a receipt.
              </p>
            </div>
            <div className="overflow-x-auto border border-white/15 bg-black/30 p-5 font-mono text-[13px] leading-relaxed">
              <p className="text-slate-300">GET /v1/invoices/inv_7c1e…/pay</p>
              <p className="text-agent-300">← 402 Payment Required</p>
              <p className="pl-4 text-slate-500">amount 3.00 tUSD8, pay to 0x3C44…93BC</p>
              <p className="mt-3 text-slate-300">GET /v1/invoices/inv_7c1e…/pay</p>
              <p className="pl-4 text-slate-500">PAYMENT-SIGNATURE: signed by the agent</p>
              <p className="font-semibold text-paid-300">← 200 OK, with a receipt</p>
            </div>
            <div className="space-y-5">
              <h4 className="text-xl font-semibold tracking-tight">Limits the agent cannot get around</h4>
              <p className="text-slate-400">
                Give the agent a wallet contract, not your own key. You set the limits and the chain enforces them. Over a limit,
                nothing moves.
              </p>
              <dl className="grid grid-cols-2 border-t border-l border-white/15 text-sm">
                {[
                  ["Most per payment", "5.00 tUSD8"],
                  ["Most per 24 hours", "20.00 tUSD8"],
                  ["May pay", "Merchants you list"],
                  ["Access ends", "On a date you set"],
                ].map(([k, v]) => (
                  <div key={k} className="border-r border-b border-white/15 p-4">
                    <dt className="text-slate-400">{k}</dt>
                    <dd className="mt-1 font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="border border-agent-400/40 bg-agent-400/10 p-4 font-mono text-[13px] text-agent-200">
                8.00 tUSD8 asked, 5.00 allowed: refused with OverPerPaymentCap
              </p>
              <p>
                <Link href="/guides/agent-wallets" className="font-medium underline decoration-agent-400 decoration-2 underline-offset-4">
                  Set up an agent wallet
                </Link>
              </p>
            </div>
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
        <ol className="mt-14 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="border-t-2 border-ink pt-4">
              <p className="font-display text-4xl font-semibold tracking-[-0.03em] text-slate-300">{i + 1}</p>
              <h3 className="mt-3 text-lg font-semibold tracking-tight">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </Band>

      {/* What a merchant can rely on */}
      <Band id="merchants" className="bg-canvas py-20 sm:py-28">
        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            <h2 className="display-2 [text-wrap:balance]">What you can rely on.</h2>
            <p className="max-w-md text-lg leading-relaxed text-slate-600">
              These are rules in the contract, not promises from a company. Anyone can read them.
            </p>
            <Link href="/signup" className="pill-ink">
              Create an account
            </Link>
          </div>
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {promises.map(([term, detail]) => (
              <div key={term} className="border-t border-slate-300 py-6">
                <dt className="text-lg font-semibold tracking-tight">{term}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-slate-600">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Band>

      {/* For developers */}
      <Band id="developers" className="bg-white py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
          <div className="space-y-6">
            <h2 className="display-2 [text-wrap:balance]">One request to take a payment.</h2>
            <p className="max-w-md text-lg leading-relaxed text-slate-600">
              The reply holds a checkout page for people and a pay URL for agents. Repeating a request is safe, and a signed
              message tells your server when the invoice is paid.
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
      <Band id="contracts" className="bg-canvas py-20 sm:py-28">
        <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
          <div className="space-y-6">
            <h2 className="display-3">Check it yourself</h2>
            <p className="text-slate-600">
              The code is open source under the MIT licence. Every payment and refund is a transaction you can look up on the QDay
              explorer.
            </p>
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
                    className="block font-mono text-xs break-all text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-ink"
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
            <p className="max-w-xl text-lg text-ink/75">
              Sign up with a passkey and the address you want to be paid at, then share a payment link.
            </p>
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
