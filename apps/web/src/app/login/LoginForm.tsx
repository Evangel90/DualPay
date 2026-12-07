"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { providerNames, SocialButtons } from "@/components/site/SocialButtons";
import { Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Provider } from "@/server/oauth";

export function LoginForm({ providers, initialError }: { providers: Provider[]; initialError: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "/api/auth/login/options",
        { method: "POST" },
      );
      const response = await startAuthentication({ optionsJSON });
      await api("/api/auth/login/verify", { body: response });
      router.push("/dashboard");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main id="hero" className="on-dark relative isolate -mt-[4.5rem] flex flex-1 items-start justify-center overflow-hidden bg-signal-600 px-4 pt-[calc(4.5rem+4rem)] pb-16 sm:pt-[calc(4.5rem+6rem)] sm:pb-24">
      <HeroBackdrop rosette="page" />
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center text-white">
          <h1 className="display-3">Sign in to DualPay</h1>
          <p className="text-white/85">
            {providers.length > 0
              ? `With ${providerNames(providers)}, or your passkey.`
              : "Use the passkey you created when you signed up."}{" "}
            There is no password.
          </p>
        </div>
        <div className="space-y-4 rounded-3xl bg-surface p-6 text-ink shadow-lift sm:p-8">
          {error && <Notice tone="bad">{error}</Notice>}
          <SocialButtons providers={providers} />
          <button className="btn w-full py-3 text-[15px]" disabled={busy} onClick={signIn}>
            {busy ? "Waiting for passkey…" : "Sign in with passkey"}
          </button>
          <p className="text-center text-sm text-muted">
            New here?{" "}
            <Link className="font-medium text-ink underline decoration-signal-400 decoration-2 underline-offset-2" href="/signup">
              Create a merchant account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
