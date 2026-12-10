"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { aevum } from "@/lib/chain";
import { PRIVY_APP_ID, PRIVY_ENABLED } from "@/lib/privy";
import { wagmiConfig } from "@/lib/wagmi";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  // Wagmi stays for payers on the checkout page and for agent wallet owners; Privy is the merchant's sign-in and wallet.
  const app = (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
  if (!PRIVY_ENABLED) return app;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["google", "github", "email", "wallet"],
        appearance: { theme: "light", accentColor: "#2545f5", walletChainType: "ethereum-only" },
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
        defaultChain: aevum,
        supportedChains: [aevum],
      }}
    >
      {app}
    </PrivyProvider>
  );
}
