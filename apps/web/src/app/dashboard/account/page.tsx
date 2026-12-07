"use client";

import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { isAddress } from "viem";
import { useSetMe } from "@/components/dashboard/me";
import { SignInMethods } from "@/components/dashboard/SignInMethods";
import { AddressLink, CopyButton, Field, Notice, PageHeader, Panel, Row } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { AEVUM_CHAIN_ID } from "@/lib/chain";
import { useMe, type Me } from "../layout";

export default function AccountPage() {
  const me = useMe();
  const setMe = useSetMe();
  const router = useRouter();
  // null = not edited yet, so the inputs show the saved values.
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAddress, setDraftAddress] = useState<string | null>(null);
  const name = draftName ?? me.name;
  const address = draftAddress ?? me.payout_address;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const addressChanged = address.toLowerCase() !== me.payout_address.toLowerCase();
  const changed = name.trim() !== me.name || addressChanged;
  const addressValid = isAddress(address);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!addressValid) return setMessage({ tone: "bad", text: "Enter a valid address: 0x followed by 40 hex characters." });
    setBusy(true);
    setMessage(null);
    try {
      setMe(await api<Me>("/api/dashboard/me", { method: "PATCH", body: { name: name.trim(), payout_address: address } }));
      setDraftName(null);
      setDraftAddress(null);
      setMessage({ tone: "ok", text: addressChanged ? "Saved. New invoices pay out to the new address." : "Saved." });
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.push("/");
  }

  return (
    <>
      <PageHeader title="Account" body="The name customers see and the address that gets paid." />
      <Panel title="Business details">
        <form onSubmit={save} className="space-y-4">
          <Field label="Business name (shown on the checkout page)">
            <input className="input max-w-md" value={name} onChange={(e) => setDraftName(e.target.value)} required maxLength={80} />
          </Field>
          <Field label="Payout address (receives tUSD8 on QDay Aevum)">
            <input
              className="input mono max-w-xl"
              value={address}
              onChange={(e) => setDraftAddress(e.target.value.trim())}
              placeholder="0x…"
              spellCheck={false}
              aria-invalid={!addressValid}
              required
            />
          </Field>
          {addressChanged && (
            <Notice>
              Only invoices created after you save use the new address. Invoices that already exist keep the address they were created with, and refunds for them still come
              from that address. Check the address carefully: DualPay cannot recover funds sent to a wrong one.
            </Notice>
          )}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <button className="btn" disabled={busy || !changed}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      </Panel>

      <Panel title="Where your money goes" body="Payments go from the payer to your payout address in one transaction. DualPay never holds them.">
        <dl>
          <Row label="Payout address">
            <span className="flex flex-wrap items-center gap-2">
              <AddressLink address={me.payout_address} full />
              <CopyButton value={me.payout_address} />
            </span>
          </Row>
          <Row label="Network">QDay Aevum testnet (chain {AEVUM_CHAIN_ID})</Row>
          <Row label="Token">
            <AddressLink address={me.token} full />
          </Row>
          <Row label="DualPay router">
            <AddressLink address={me.router} full />
          </Row>
          <Row label="Merchant ID">
            <span className="mono">{me.id}</span>
          </Row>
        </dl>
      </Panel>

      <Panel title="Sign in" body="Ways you can sign in to this account. There is no password.">
        <Suspense fallback={null}>
          <SignInMethods />
        </Suspense>
        <button type="button" className="btn-secondary mt-6" onClick={signOut}>
          Sign out
        </button>
      </Panel>
    </>
  );
}
