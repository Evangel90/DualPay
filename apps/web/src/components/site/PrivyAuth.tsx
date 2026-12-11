"use client";

import { useCreateWallet, useLoginWithOAuth, useLoginWithPasskey, usePrivy, useSignupWithPasskey, useWallets } from "@privy-io/react-auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { CopyButton, Field, Notice } from "@/components/ui";
import { api, ApiRequestError, errorMessage } from "@/lib/api";
import { PRIVY_ENABLED } from "@/lib/privy";

type Mode = "login" | "signup";

interface NewUser {
  status: "new";
  email: string | null;
  suggested_name: string | null;
  wallets: { address: string; embedded: boolean }[];
}

const COPY: Record<Mode, { title: string; body: string }> = {
  signup: {
    title: "Create a merchant account",
    body: "Continue with Google or a passkey. You get a wallet to be paid in, or can use one you already have.",
  },
  login: { title: "Sign in", body: "With the Google account or passkey you signed up with." },
};

/** Sign-in and sign-up through Privy. A new user then names the store and picks the payout wallet. */
export function PrivyAuth({ mode }: { mode: Mode }) {
  return (
    <main id="hero" className="on-dark relative isolate -mt-[4.5rem] flex flex-1 items-start justify-center overflow-hidden bg-signal-600 px-4 pt-[calc(4.5rem+4rem)] pb-16 sm:pt-[calc(4.5rem+6rem)] sm:pb-24">
      <HeroBackdrop rosette="page" />
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center text-white">
          <h1 className="display-3">{COPY[mode].title}</h1>
          <p className="text-white/85">{COPY[mode].body}</p>
        </div>
        <div className="space-y-4 rounded-3xl bg-surface p-6 text-ink shadow-lift sm:p-8">
          {PRIVY_ENABLED ? (
            <AuthFlow mode={mode} />
          ) : (
            <Notice tone="bad">
              Sign-in is not configured. Set NEXT_PUBLIC_PRIVY_APP_ID and PRIVY_APP_SECRET in .env and restart the server.
            </Notice>
          )}
        </div>
      </div>
    </main>
  );
}

function AuthFlow({ mode }: { mode: Mode }) {
  const { ready, authenticated, logout, getAccessToken } = usePrivy();
  const google = useLoginWithOAuth();
  const passkeyLogin = useLoginWithPasskey();
  const passkeySignup = useSignupWithPasskey();
  const { wallets } = useWallets();
  const { createWallet } = useCreateWallet();
  const creatingWallet = useRef(false);
  const router = useRouter();
  const [newUser, setNewUser] = useState<NewUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const exchanging = useRef(false);

  /** Trades the Privy session for a DualPay one, or learns this is a new merchant. */
  const exchange = useCallback(() => {
    if (exchanging.current) return;
    exchanging.current = true;
    getAccessToken()
      .then((token) => api<{ status: "signed_in" } | NewUser>("/api/auth/privy", { body: { access_token: token } }))
      .then((result) => {
        setError(null);
        if (result.status === "signed_in") router.replace("/dashboard");
        else setNewUser(result);
      })
      .catch((err) => {
        if (err instanceof ApiRequestError && err.status === 401) {
          // The Privy session ended (expired, or signed out in another tab). Start over instead of retrying forever.
          setNewUser(null);
          void logout();
          setError("Your sign-in ended before the account was set up. Start again.");
        } else setError(errorMessage(err));
      })
      .finally(() => {
        exchanging.current = false;
      });
  }, [getAccessToken, router, logout]);

  useEffect(() => {
    if (ready && authenticated && !newUser && !apiKey) exchange();
  }, [ready, authenticated, newUser, apiKey, exchange]);

  // A new user's wallet can land a moment after sign-in, and some sign-in paths (a new passkey, for one)
  // do not create it at all. Create it if needed, then ask the server again until it shows up.
  const waitingForWallet = newUser !== null && newUser.wallets.length === 0;
  useEffect(() => {
    if (!waitingForWallet) return;
    if (!creatingWallet.current && wallets.length === 0) {
      creatingWallet.current = true;
      createWallet().catch((err) => {
        // "Already has a wallet": Privy created it itself, which is fine.
        if (!/already has/i.test(errorMessage(err))) setError(`Could not create your wallet: ${errorMessage(err)}`);
      });
    }
    const timer = setInterval(exchange, 2000);
    return () => clearInterval(timer);
  }, [waitingForWallet, wallets.length, createWallet, exchange]);

  if (apiKey) {
    return (
      <>
        <Notice tone="ok">Account created. Sign in the same way next time.</Notice>
        <div>
          <span className="label">Your first API key, shown only once</span>
          <p className="mono break-all rounded-xl bg-canvas p-3">{apiKey}</p>
          <div className="mt-2">
            <CopyButton value={apiKey} label="Copy key" />
          </div>
        </div>
        <Link className="btn w-full py-3 text-[15px]" href="/dashboard">
          Go to dashboard
        </Link>
      </>
    );
  }

  if (newUser) {
    return (
      <FinishSignup
        user={newUser}
        onCreated={setApiKey}
        onSwitch={async () => {
          await logout();
          setNewUser(null);
        }}
        getAccessToken={getAccessToken}
      />
    );
  }

  const signingIn = ready && authenticated;
  const busy = !ready || signingIn || google.loading;
  // A new passkey is created on sign-up; signing in asks for an existing one.
  const withPasskey = () =>
    (mode === "signup" ? passkeySignup.signupWithPasskey() : passkeyLogin.loginWithPasskey()).catch((err) =>
      setError(errorMessage(err)),
    );
  return (
    <>
      <button
        type="button"
        className="btn w-full py-3 text-[15px]"
        disabled={busy}
        onClick={() => google.initOAuth({ provider: "google" }).catch((err) => setError(errorMessage(err)))}
      >
        {busy ? "Signing in…" : "Continue with Google"}
      </button>
      <button type="button" className="btn-secondary w-full py-3 text-[15px]" disabled={busy} onClick={withPasskey}>
        {mode === "signup" ? "Create a passkey" : "Sign in with a passkey"}
      </button>
      {error && (
        <Notice tone="bad">
          {error}{" "}
          <button type="button" className="underline" onClick={() => void logout()}>
            Start again
          </button>
        </Notice>
      )}
      <p className="text-center text-sm text-muted">
        {mode === "signup" ? "Already registered? " : "New to DualPay? "}
        <Link
          className="font-medium text-ink underline decoration-signal-400 decoration-2 underline-offset-2"
          href={mode === "signup" ? "/login" : "/signup"}
        >
          {mode === "signup" ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </>
  );
}

function FinishSignup({
  user,
  onCreated,
  onSwitch,
  getAccessToken,
}: {
  user: NewUser;
  onCreated: (apiKey: string) => void;
  onSwitch: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}) {
  const [name, setName] = useState(user.suggested_name ?? "");
  const [chosen, setChosen] = useState("");
  // The wallet list can fill in after this form first renders, so default to its first entry until one is chosen.
  const payout = chosen || user.wallets[0]?.address || "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const result = await api<{ api_key: string }>("/api/auth/privy/signup", {
        body: { access_token: token, name, payout_address: payout },
      });
      onCreated(result.api_key);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (user.wallets.length === 0) {
    return <Notice>Setting up your wallet…</Notice>;
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-muted">
        Signed in{user.email ? ` as ${user.email}` : ""}. One more step.{" "}
        <button type="button" className="underline" onClick={() => void onSwitch()}>
          Use another account
        </button>
      </p>
      <Field label="Store name">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </Field>
      <Field label="Get paid in (tUSD8 on QDay Aevum)">
        <select className="input mono" value={payout} onChange={(e) => setChosen(e.target.value)}>
          {user.wallets.map((w) => (
            <option key={w.address} value={w.address}>
              {w.address.slice(0, 10)}…{w.address.slice(-6)} {w.embedded ? "· wallet created for you" : "· your wallet"}
            </option>
          ))}
        </select>
      </Field>
      <p className="text-xs text-muted">
        Payments go straight to this wallet; DualPay never holds them. You can export its key from the dashboard at any time.
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      <button className="btn w-full py-3 text-[15px]" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
