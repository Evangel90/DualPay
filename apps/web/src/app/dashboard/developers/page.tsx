"use client";

import { ApiKeysPanel } from "@/components/dashboard/ApiKeysPanel";
import { WebhooksPanel } from "@/components/dashboard/WebhooksPanel";
import { Icon, PageHeader } from "@/components/ui";

const LINKS = [
  { href: "/docs#quickstart", title: "API quickstart", body: "Create an invoice with one request." },
  { href: "/docs#webhooks", title: "Webhook reference", body: "Events, signatures and retries." },
  { href: "/guides", title: "Setup guides", body: "WooCommerce, Shopify and AI agents." },
];

export default function DevelopersPage() {
  return (
    <>
      <PageHeader title="Developers" body="Keys for the API and your store plugins, and the endpoint DualPay tells when an invoice changes." />
      <ul className="grid gap-3 sm:grid-cols-3">
        {LINKS.map((l) => (
          <li key={l.href}>
            <a
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card transition-colors hover:border-slate-300"
            >
              <span>
                <span className="block text-sm font-semibold">{l.title}</span>
                <span className="block text-[13px] text-muted">{l.body}</span>
              </span>
              <Icon name="external" className="mt-0.5 h-4 w-4 text-slate-400 group-hover:text-ink" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      <ApiKeysPanel />
      <WebhooksPanel />
    </>
  );
}
