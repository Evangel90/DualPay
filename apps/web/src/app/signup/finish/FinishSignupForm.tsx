"use client";

import Link from "next/link";
import { useState } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { CopyButton, Field, Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export function FinishSignupForm({
  providerLabel,
  email,
  suggestedName,
}: {
  providerLabel: string;
  email: string | null;
  suggestedName: string;
}) {
  const [name, setName] = useState(suggestedName);
  const [payoutAddress, setPayoutAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ api_key: string }>("/api/auth/oauth/complete", {
        body: { name, payout_address: payoutAddress },
      });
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
          <h1 className="display-3">Finish creating your account</h1>
          <p className="text-white/85">
            Signed in with {providerLabel}
            {email ? ` as ${email}` : ""}. Name your store and say where to send your tUSD8.
          </p>
        </div>
        {apiKey ? (
          <div className="space-y-4 rounded-3xl bg-surface p-6 text-ink shadow-lift sm:p-8">
            <Notice tone="ok">Account created. Sign in with {providerLabel} from now on.</Notice>
            <div>
              <span className="label">Your first API key, shown only once</span>
              <p className="mono rounded-xl bg-canvas p-3 break-all">{apiKey}</p>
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
              {busy ? "Creating account…" : "Create account"}
            </button>
            <p className="text-center text-sm text-muted">
              Wrong account?{" "}
              <Link className="font-medium text-ink underline decoration-signal-400 decoration-2 underline-offset-2" href="/signup">
                Start again
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
