import type { Metadata } from "next";
import Link from "next/link";
import { CopyButtons } from "@/components/docs/CopyButtons";
import { PageHero } from "@/components/site/PageHero";
import { readRepoFile, renderMarkdown } from "@/lib/markdown";

export const metadata: Metadata = {
  title: "API reference",
  description: "Create invoices, let agents pay them over x402, refund payments and receive signed webhooks from DualPay on QDay Aevum.",
};

const START = [
  { href: "#quickstart", title: "Quickstart", body: "Your first invoice, paid, in five steps." },
  { href: "#agent-checkout-over-x402", title: "Agent checkout", body: "How an agent pays a pay URL over x402." },
  { href: "#webhooks", title: "Webhooks", body: "Know the moment an invoice is paid." },
  { href: "#ai-agents", title: "AI agents", body: "The MCP server, its tools and agent wallets." },
];

/**
 * docs/API.md is the single source for the API reference: it is read and rendered when the page is built, so the
 * page and the file in the repository never drift apart.
 */
function loadApiDoc() {
  // The page has its own title, so drop the file's.
  return renderMarkdown(readRepoFile("docs/API.md").replace(/^# .*\n/, ""));
}

export default function DocsPage() {
  const { html, toc } = loadApiDoc();
  return (
    <main>
      <PageHero>
        <div className="max-w-3xl space-y-4">
          <h1 className="display-2">API reference</h1>
          <p className="text-lg leading-relaxed text-white/85">
            Create invoices from your server, let people and agents pay them, and fulfil orders when a signed webhook arrives.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard/developers" className="pill-light px-5 py-2.5 text-sm">
            Get an API key
          </Link>
          <Link href="/guides" className="pill-outline-dark px-5 py-2.5 text-sm">
            Browse guides
          </Link>
        </div>
        <ul className="flex flex-wrap gap-x-8 pt-0.5 text-[15px]">
          {START.map((s) => (
            <li key={s.href}>
              <a href={s.href} title={s.body} className="inline-block py-2 font-medium underline decoration-white/40 decoration-2 underline-offset-4 hover:decoration-white">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </PageHero>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-6 text-sm">
            <p className="eyebrow mb-4 text-slate-500">On this page</p>
            <ul className="space-y-1 border-l border-slate-200">
              {toc.map((h) => (
                <li key={h.id} className={h.depth === 3 ? "pl-6" : "pt-2 first:pt-0"}>
                  <a
                    href={`#${h.id}`}
                    className={`-ml-px block border-l-2 border-transparent py-0.5 hover:border-signal-500 ${
                      h.depth === 3 ? "text-slate-500 hover:text-ink" : "pl-4 font-medium text-slate-800 hover:text-ink"
                    }`}
                  >
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="max-w-3xl min-w-0 space-y-8">
          <details className="rounded-2xl border border-slate-200 bg-white p-4 lg:hidden">
            <summary className="-m-4 cursor-pointer p-4 text-sm font-medium">On this page</summary>
            <ul className="mt-1.5 text-sm">
              {toc
                .filter((h) => h.depth === 2)
                .map((h) => (
                  <li key={h.id}>
                    <a href={`#${h.id}`} className="block py-2 text-slate-700 hover:text-slate-900 hover:underline">
                      {h.text}
                    </a>
                  </li>
                ))}
            </ul>
          </details>
          <article id="api-doc" className="prose-doc" dangerouslySetInnerHTML={{ __html: html }} />
          <CopyButtons containerId="api-doc" />
        </div>
      </div>
    </main>
  );
}
