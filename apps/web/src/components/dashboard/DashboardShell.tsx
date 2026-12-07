"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { Wordmark } from "@/components/site/Logo";
import { Icon, shorten, type IconName } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "./me";

const TABS: { href: string; label: string; icon: IconName; also?: string }[] = [
  { href: "/dashboard", label: "Overview", icon: "home" },
  { href: "/dashboard/payments", label: "Payments", icon: "receipt", also: "/dashboard/invoices" },
  { href: "/dashboard/agent", label: "Agent wallet", icon: "bot" },
  { href: "/dashboard/developers", label: "Developers", icon: "code" },
  { href: "/dashboard/account", label: "Account", icon: "user" },
];

/** Help that lives outside the dashboard, so it opens in a new tab and the merchant keeps their place. */
const HELP: { href: string; label: string; icon: IconName }[] = [
  { href: "/guides", label: "Setup guides", icon: "book" },
  { href: "/docs", label: "API reference", icon: "code" },
];

/**
 * The signed-in dashboard frame: a sidebar on large screens (the business, one link per job, help, sign out) beside
 * a light canvas of white cards, and a top bar with a menu on phones. Pages render their own heading.
 */
export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  // The phone menu remembers which page it was opened on, so it closes by itself after a navigation.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuOpen = menuFor === pathname;
  const isActive = (tab: (typeof TABS)[number]) =>
    tab.href === "/dashboard" ? pathname === tab.href : pathname.startsWith(tab.href) || (!!tab.also && pathname.startsWith(tab.also));

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.push("/");
  }

  const account = (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-signal-700">
        {me.name.trim().charAt(0).toUpperCase() || "D"}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold" title={me.name}>
          {me.name}
        </p>
        <p className="font-mono text-xs text-white/70" title={`Payout address ${me.payout_address}`}>
          {shorten(me.payout_address)}
        </p>
      </div>
    </div>
  );

  const nav = (
    <nav aria-label="Dashboard">
      <ul className="space-y-0.5">
        {TABS.map((tab) => {
          const active = isActive(tab);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors max-lg:py-2.5 ${
                  active ? "bg-white font-semibold text-ink" : "text-white/85 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon name={tab.icon} className={`h-[18px] w-[18px] ${active ? "text-signal-600" : "text-white/70"}`} />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  const help = (
    <div className="space-y-3">
      <div>
        <p className="eyebrow px-3 pb-2 text-white/60">Help</p>
        <ul className="space-y-0.5">
          {HELP.map((h) => (
            <li key={h.href}>
              <a
                href={h.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-white/85 max-lg:py-2.5 hover:bg-white/10 hover:text-white"
              >
                <Icon name={h.icon} className="h-[18px] w-[18px] text-white/70" />
                <span className="flex-1">{h.label}</span>
                <Icon name="external" className="h-3.5 w-3.5 text-white/50 group-hover:text-white" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={signOut}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm max-lg:py-2.5 text-white/85 hover:bg-white/10 hover:text-white"
      >
        <Icon name="out" className="h-[18px] w-[18px] text-white/70" />
        Sign out
      </button>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col bg-canvas lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* Large screens: sidebar */}
      <aside className="on-dark relative isolate hidden overflow-hidden bg-signal-600 text-white lg:block">
        <HeroBackdrop lanes={false} rosette="side" />
        <div className="sticky top-0 flex h-screen flex-col gap-6 px-3 py-5">
          <Link href="/" aria-label="DualPay home" className="self-start rounded-lg px-2">
            <Wordmark dark />
          </Link>
          <div className="rounded-2xl bg-white/10 p-3">{account}</div>
          {nav}
          <div className="mt-auto">{help}</div>
        </div>
      </aside>

      {/* Phones and tablets: top bar with a menu */}
      <header className="on-dark sticky top-0 z-30 bg-signal-600 text-white lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" aria-label="DualPay home" className="rounded-lg">
            <Wordmark dark />
          </Link>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="dashboard-menu"
            onClick={() => setMenuFor(menuOpen ? null : pathname)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10"
          >
            <span className="sr-only">{menuOpen ? "Close menu" : "Open menu"}</span>
            <Icon name={menuOpen ? "close" : "menu"} className="h-5 w-5" />
          </button>
        </div>
        {menuOpen && (
          <div id="dashboard-menu" className="slide-in max-h-[calc(100dvh-3.5rem)] space-y-5 overflow-y-auto border-t border-white/15 px-3 py-4">
            <div className="px-2">{account}</div>
            {nav}
            {help}
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">{children}</main>
    </div>
  );
}
