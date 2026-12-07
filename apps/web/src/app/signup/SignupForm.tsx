"use client";

import { startRegistration } from "@simplewebauthn/browser";
import Link from "next/link";
import { useState } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { providerNames, SocialButtons } from "@/components/site/SocialButtons";
import { CopyButton, Field, Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Provider } from "@/server/oauth";

export function SignupForm({ providers }: { providers: Provider[] }) {
  const [name, setName] = useState("");
  const [payoutAddress, setPayoutAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const optionsJSON = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
        "/api/auth/register/options",
        { body: { name, payout_address: payoutAddress } },
      );
      const response = await startRegistration({ optionsJSON });
      const result = await api<{ api_key: string }>("/api/auth/register/verify", { body: response });
      setApiKey(result.api_key);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="hero" className="on-dark relative isolate -mt-[4.5rem] flex flex-1 items-start justify-center overflow-hidden bg-signal-600 px-4 pt-[calc(4.5rem+4rem)] pb-16 sm:pt-[calc(4.5rem+6rem)] sm:pb-24">
      <HeroBackdrop rosette="page" />
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center text-white">
          <h1 className="display-3">Create a merchant account</h1>
          <p className="text-white/85">
            {providers.length > 0
              ? `Continue with ${providerNames(providers)}, or use a passkey. No password.`
              : "A name, the address you want to be paid at, and a passkey. No password."}
          </p>
        </div>
      {apiKey ? (
        <div className="space-y-4 rounded-3xl bg-surface p-6 text-ink shadow-lift sm:p-8">
          <Notice tone="ok">Account created. Your passkey is your login.</Notice>
          <div>
            <span className="label">Your first API key, shown only once</span>
            <p className="mono rounded-xl bg-canvas p-3">{apiKey}</p>
            <div className="mt-2">
              <CopyButton value={apiKey} label="Copy key" />
            </div>
          </div>
          <Link className="btn w-full py-3 text-[15px]" href="/dashboard">
            Go to dashboard
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 rounded-3xl bg-surface p-6 text-ink shadow-lift sm:p-8">
          <SocialButtons providers={providers} />
          <Field label="Store name">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </Field>
          <Field label="Payout address (receives tUSD8 on Aevum)">
            <input
              className="input mono"
              value={payoutAddress}
              onChange={(e) => setPayoutAddress(e.target.value.trim())}
              placeholder="0x…"
              pattern="^0x[0-9a-fA-F]{40}$"
              required
            />
          </Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <button className="btn w-full py-3 text-[15px]" disabled={busy}>
            {busy ? "Waiting for passkey…" : "Create account with passkey"}
          </button>
          <p className="text-center text-sm text-muted">
            Already registered?{" "}
            <Link className="font-medium text-ink underline decoration-signal-400 decoration-2 underline-offset-2" href="/login">
              Sign in
            </Link>
          </p>
        </form>
      )}
      </div>
    </main>
  );
}
