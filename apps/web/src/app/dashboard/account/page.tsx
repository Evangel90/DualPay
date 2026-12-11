"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useCallback, useEffect, useState } from "react";
import { RefundSetup, useRefundStatus } from "@/components/dashboard/RefundSetup";
import { useSetMe } from "@/components/dashboard/me";
import { Withdraw } from "@/components/dashboard/Withdraw";
import { AddressLink, CopyButton, Field, Notice, PageHeader, Panel, Row } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { AEVUM_CHAIN_ID } from "@/lib/chain";
import { PRIVY_ENABLED } from "@/lib/privy";
import { useSignOut } from "@/lib/useSignOut";
import { useMe, type Me } from "../layout";

interface OwnWallet {
  address: string;
  embedded: boolean;
}

export default function AccountPage() {
  const me = useMe();
  const setMe = useSetMe();
  const signOut = useSignOut();
  const refunds = useRefundStatus();
  // null = not edited yet, so the inputs show the saved values.
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftAddress, setDraftAddress] = useState<string | null>(null);
  const name = draftName ?? me.name;
  const address = draftAddress ?? me.payout_address;
  const [wallets, setWallets] = useState<OwnWallet[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const loadWallets = useCallback(() => {
    api<{ wallets: OwnWallet[] }>("/api/dashboard/wallets")
      .then((r) => setWallets(r.wallets))
      .catch(() => setWallets([]));
  }, []);
  useEffect(loadWallets, [loadWallets]);

  const addressChanged = address.toLowerCase() !== me.payout_address.toLowerCase();
  const changed = name.trim() !== me.name || addressChanged;
  // The saved address is always offered, even if it is no longer linked.
  const options: OwnWallet[] = [...(wallets ?? [])];
  if (!options.some((w) => w.address.toLowerCase() === me.payout_address.toLowerCase())) {
    options.unshift({ address: me.payout_address, embedded: false });
  }
  const payoutIsEmbedded = wallets?.some((w) => w.embedded && w.address.toLowerCase() === me.payout_address.toLowerCase()) ?? false;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      setMe(await api<Me>("/api/dashboard/me", { method: "PATCH", body: { name: name.trim(), payout_address: address } }));
      setDraftName(null);
      setDraftAddress(null);
      setMessage({
        tone: "ok",
        text: addressChanged ? "Saved. New invoices pay out to the new wallet. Enable refunds for it below." : "Saved.",
      });
      void refunds.reload();
    } catch (err) {
      setMessage({ tone: "bad", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Account" body="The name customers see and the wallet that gets paid." />
      <Panel title="Business details">
        <form onSubmit={save} className="space-y-4">
          <Field label="Business name (shown on the checkout page)">
            <input className="input max-w-md" value={name} onChange={(e) => setDraftName(e.target.value)} required maxLength={80} />
          </Field>
          <Field label="Payout wallet (receives tUSD8 on QDay Aevum)">
            <select className="input mono max-w-xl" value={address} onChange={(e) => setDraftAddress(e.target.value)}>
              {options.map((w) => (
                <option key={w.address} value={w.address}>
                  {w.address} {w.embedded ? "· created for you" : ""}
                </option>
              ))}
            </select>
          </Field>
          {PRIVY_ENABLED && <LinkWalletButton onLinked={loadWallets} />}
          {addressChanged && (
            <Notice>
              Only invoices created after you save use the new wallet. Invoices that already exist keep the address they were created with,
              and refunds for them still come from that address.
            </Notice>
          )}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <button className="btn" disabled={busy || !changed}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      </Panel>

      <Withdraw />

      <div id="refunds">
        <Panel title="Refunds" body="Let DualPay send refunds from your payout wallet, for the dashboard, the API and your store plugins.">
          {refunds.error && <Notice tone="bad">{refunds.error}</Notice>}
          {refunds.status && <RefundSetup status={refunds.status} onChange={refunds.reload} />}
        </Panel>
      </div>

      <Panel title="Where your money goes" body="Payments go from the payer to your payout wallet in one transaction. DualPay never holds them.">
        <dl>
          <Row label="Payout wallet">
            <span className="flex flex-wrap items-center gap-2">
              <AddressLink address={me.payout_address} full />
              <CopyButton value={me.payout_address} />
              {PRIVY_ENABLED && payoutIsEmbedded && <ExportKeyButton address={me.payout_address} />}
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

      <Panel title="Sign in" body="You sign in with Google or a passkey, through Privy. There is no password.">
        <button type="button" className="btn-secondary" onClick={signOut}>
          Sign out
        </button>
      </Panel>
    </>
  );
}

function LinkWalletButton({ onLinked }: { onLinked: () => void }) {
  const { linkWallet, user } = usePrivy();
  const linked = user?.linkedAccounts.length ?? 0;
  // Privy updates the user once the wallet is linked; refetch the list then.
  useEffect(() => {
    if (linked) onLinked();
  }, [linked, onLinked]);
  return (
    <button type="button" className="text-sm text-muted underline hover:text-ink" onClick={() => linkWallet()}>
      Use a wallet you already have
    </button>
  );
}

function ExportKeyButton({ address }: { address: string }) {
  const { exportWallet } = usePrivy();
  return (
    <button type="button" className="text-sm text-muted underline hover:text-ink" onClick={() => void exportWallet({ address })}>
      Export key
    </button>
  );
}
