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
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
      <h1 className="text-2xl font-semibold">Create a merchant account</h1>
      {apiKey ? (
        <div className="card mt-6 space-y-4">
          <Notice tone="ok">Account created. Your passkey is your login.</Notice>
          <div>
            <span className="label">Your first API key — shown only once</span>
            <p className="mono rounded-lg bg-canvas p-3">{apiKey}</p>
            <div className="mt-2">
              <CopyButton value={apiKey} label="Copy key" />
            </div>
          </div>
          <Link className="btn w-full" href="/dashboard">
            Go to dashboard
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="card mt-6 space-y-4">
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
          <button className="btn w-full" disabled={busy}>
            {busy ? "Waiting for passkey…" : "Create account with passkey"}
          </button>
          <p className="text-center text-sm text-muted">
            Already registered?{" "}
            <Link className="text-accent hover:underline" href="/login">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </main>
  );
}
