import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/PageHero";
import { GUIDES } from "./guides";

export const metadata: Metadata = {
  title: "Guides",
  description: "Step-by-step guides for taking DualPay payments in Shopify and WooCommerce, with payment links and from AI agents.",
};

const GROUPS = Array.from(new Set(GUIDES.map((g) => g.group)));

export default function GuidesIndex() {
  return (
    <div>
      <PageHero>
        <h1 className="display-2">Start taking payments.</h1>
        <p className="max-w-2xl text-lg leading-relaxed text-white/85">
          Pick where you sell. Each guide takes you from zero to your first test payment.
        </p>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-12 px-4 py-12 sm:px-6 sm:py-16">
        {GROUPS.map((group) => (
          <section key={group} aria-labelledby={`group-${group}`} className="grid gap-x-12 gap-y-4 lg:grid-cols-[14rem_1fr]">
            <h2 id={`group-${group}`} className="display-3 lg:pt-5">
              {group}
            </h2>
            <ul className="border-b border-slate-200">
              {GUIDES.filter((g) => g.group === group).map((g) => (
                <li key={g.slug} className="border-t border-slate-200">
                  <Link href={`/guides/${g.slug}`} className="group grid gap-x-8 gap-y-1 py-6 sm:grid-cols-[14rem_1fr]">
                    <span className="text-lg font-semibold tracking-tight text-ink underline decoration-transparent decoration-2 underline-offset-4 group-hover:decoration-signal-500">
                      {g.title}
                    </span>
                    <span className="text-[15px] leading-relaxed text-slate-600">{g.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="flex flex-col justify-between gap-5 bg-agent-400 p-7 sm:flex-row sm:items-center sm:p-10">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight">Building your own integration?</h2>
            <p className="text-ink/75">The API reference covers invoices, the 402 pay URL, refunds and webhooks.</p>
          </div>
          <Link href="/docs" className="pill-ink shrink-0">
            API reference
          </Link>
        </section>
      </div>
    </div>
  );
}
