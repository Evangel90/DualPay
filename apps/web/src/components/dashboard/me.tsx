"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Wordmark } from "@/components/site/Logo";
import { api, ApiRequestError } from "@/lib/api";

/** The signed-in merchant and the contract addresses this server uses. */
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

const ME_KEY = ["me"];

/** Puts fresh merchant details in the cache after the account page saves them. */
export function useSetMe() {
  const client = useQueryClient();
  return (me: Me) => client.setQueryData(ME_KEY, me);
}

/** Loads the merchant, sends signed-out visitors to /login, and renders the dashboard once it knows who is here. */
export function MeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ME_KEY, queryFn: () => api<Me>("/api/dashboard/me"), retry: false });
  const signedOut = query.error instanceof ApiRequestError && query.error.status === 401;

  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);

  if (!query.data) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-canvas p-10">
        <Wordmark />
        <p className="text-sm text-muted" role="status">
          {query.error && !signedOut ? "The dashboard could not load. Check your connection and reload." : "Loading your dashboard…"}
        </p>
      </main>
    );
  }
  return <MeContext.Provider value={query.data}>{children}</MeContext.Provider>;
}
