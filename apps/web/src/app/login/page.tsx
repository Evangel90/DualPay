"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <main className="flex flex-1 items-start justify-center bg-canvas px-4 py-16 sm:py-24">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="eyebrow text-signal-700">Merchant dashboard</p>
          <h1 className="display-3">Sign in to DualPay</h1>
          <p className="text-muted">Use the passkey you created when you signed up. There is no password.</p>
        </div>
        <div className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
          {error && <Notice tone="bad">{error}</Notice>}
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
