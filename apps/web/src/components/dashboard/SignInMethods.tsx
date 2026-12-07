"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { authErrorMessage, PROVIDER_MARK } from "@/components/site/SocialButtons";
import { Notice, Row } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Provider } from "@/server/oauth";

type Methods = {
  passkeys: number;
  linked: { provider: Provider; email: string | null; linked_at: string }[];
  available: Provider[];
};

const LABEL: Record<Provider, string> = { google: "Google", github: "GitHub" };

/** Passkeys and Google or GitHub accounts on the account page, with link and unlink. */
export function SignInMethods() {
  const params = useSearchParams();
  const [methods, setMethods] = useState<Methods | null>(null);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api<Methods>("/api/dashboard/sign-in-methods").then(setMethods, (err) => setError(errorMessage(err))), []);
  useEffect(() => {
    load();
  }, [load]);

  async function unlink(provider: Provider) {
    setBusy(provider);
    setError(null);
    try {
      await api(`/api/auth/oauth/${provider}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const linkedParam = params.get("linked") as Provider | null;
  const redirectError = authErrorMessage(params.get("error") ?? undefined);
  if (!methods) return error ? <Notice tone="bad">{error}</Notice> : <p className="text-sm text-muted">Loading…</p>;

  const providers = [...new Set<Provider>([...methods.available, ...methods.linked.map((l) => l.provider)])];
  return (
    <div className="space-y-4">
      {linkedParam && LABEL[linkedParam] && <Notice tone="ok">{LABEL[linkedParam]} is linked. You can sign in with it now.</Notice>}
      {redirectError && <Notice tone="bad">{redirectError}</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      <dl>
        <Row label="Passkeys">{methods.passkeys === 0 ? "None" : methods.passkeys === 1 ? "1 passkey" : `${methods.passkeys} passkeys`}</Row>
        {providers.map((p) => {
          const linked = methods.linked.find((l) => l.provider === p);
          const Mark = PROVIDER_MARK[p];
          return (
            <Row
              key={p}
              label={
                <span className="inline-flex items-center gap-2">
                  <Mark className="h-4 w-4" />
                  {LABEL[p]}
                </span>
              }
            >
              <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {linked ? (
                  <>
                    <span>Linked{linked.email ? ` as ${linked.email}` : ""}</span>
                    <button type="button" className="btn-secondary" disabled={busy === p} onClick={() => unlink(p)}>
                      {busy === p ? "Unlinking…" : "Unlink"}
                    </button>
                  </>
                ) : (
                  <a className="btn-secondary" href={`/api/auth/oauth/${p}?intent=link`}>
                    Link {LABEL[p]}
                  </a>
                )}
              </span>
            </Row>
          );
        })}
      </dl>
    </div>
  );
}
