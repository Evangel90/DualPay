"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api, ApiRequestError } from "@/lib/api";

export interface Me {
  id: string;
  name: string;
  payout_address: string;
  router: `0x${string}`;
  token: `0x${string}`;
  agent_wallet_factory: `0x${string}` | null;
  relayer: `0x${string}` | null;
}

const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;

const NAV = [
  ["/dashboard", "Invoices"],
  ["/dashboard/api-keys", "API keys"],
  ["/dashboard/webhooks", "Webhooks"],
  ["/dashboard/agent", "Agent wallet"],
] as const;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>("/api/dashboard/me")
      .then(setMe)
      .catch((err) => {
        if (err instanceof ApiRequestError && err.status === 401) router.replace("/login");
      });
  }, [router]);

  if (!me) return <main className="p-10 text-sm text-muted">Loading…</main>;

  return (
    <MeContext.Provider value={me}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
          <Link href="/dashboard" className="font-semibold">
            DualPay
          </Link>
          <nav className="flex flex-1 flex-wrap gap-1">
            {NAV.map(([href, label]) => {
              const active = href === "/dashboard" ? pathname === href || pathname.startsWith("/dashboard/invoices") : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`rounded-lg px-3 py-1.5 text-sm ${active ? "bg-canvas font-medium" : "text-muted hover:text-ink"}`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          <span className="text-sm text-muted">{me.name}</span>
          <button
            className="text-sm text-muted underline hover:text-ink"
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" });
              router.push("/");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">{children}</main>
    </MeContext.Provider>
  );
}
