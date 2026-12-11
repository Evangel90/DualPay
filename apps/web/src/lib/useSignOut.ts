"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useRouter } from "next/navigation";
import { api } from "./api";
import { PRIVY_ENABLED } from "./privy";

/** Ends the DualPay session and the Privy one, then goes home. */
export function useSignOut() {
  const router = useRouter();
  // PRIVY_ENABLED is fixed at build time, so the hook order never changes between renders.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const privy = PRIVY_ENABLED ? usePrivy() : null;
  return async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    await privy?.logout().catch(() => null);
    router.push("/");
  };
}
