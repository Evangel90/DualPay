"use client";

import { startRegistration } from "@simplewebauthn/browser";
import Link from "next/link";
import { useState } from "react";
import { CopyButton, Field, Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function SignupPage() {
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
    <main className="flex flex-1 items-start justify-center bg-canvas px-4 py-16 sm:py-24">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="eyebrow text-signal-700">Start selling</p>
          <h1 className="display-3">Create a merchant account</h1>
          <p className="text-muted">A name, the address you want to be paid at, and a passkey. No password.</p>
        </div>
      {apiKey ? (
        <div className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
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
        <form onSubmit={submit} className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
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
