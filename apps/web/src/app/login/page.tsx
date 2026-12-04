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
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <div className="card mt-6 space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <button className="btn w-full" disabled={busy} onClick={signIn}>
          {busy ? "Waiting for passkey…" : "Sign in with passkey"}
        </button>
        <p className="text-center text-sm text-muted">
          New here?{" "}
          <Link className="text-accent hover:underline" href="/signup">
            Create a merchant account
          </Link>
        </p>
      </div>
    </main>
  );
}
