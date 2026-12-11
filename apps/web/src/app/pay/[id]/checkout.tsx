"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseSignature } from "viem";
import { useReadContract } from "wagmi";
import { signTypedData } from "wagmi/actions";
import { HeroBackdrop } from "@/components/site/HeroBackdrop";
import { Wordmark } from "@/components/site/Logo";
import { AddressLink, Notice, TxLink } from "@/components/ui";
import { WalletGate } from "@/components/wallet";
import { api, ApiRequestError, errorMessage } from "@/lib/api";
import { AEVUM_CHAIN_ID, erc20Abi, receiveWithAuthorizationTypes, routerAbi, tokenDomain } from "@/lib/chain";
import { ensureAllowance, sendAndWait } from "@/lib/tx";
import type { PublicInvoice } from "@/lib/types";
import { wagmiConfig } from "@/lib/wagmi";

type Step =
  | { name: "idle" }
  | { name: "working"; text: string }
  | { name: "confirming"; txHash?: string }
  | { name: "failed"; text: string };

const REDIRECT_SECONDS = 6;

export function Checkout({ invoiceId }: { invoiceId: string }) {
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [missing, setMissing] = useState(false);
  const [step, setStep] = useState<Step>({ name: "idle" });
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(
    () =>
      api<PublicInvoice>(`/api/checkout/${invoiceId}`)
        .then(setInvoice)
        .catch((err) => {
          if (err instanceof ApiRequestError && err.status === 404) setMissing(true);
        }),
    [invoiceId],
  );

  useEffect(() => {
    void load();
    const poll = setInterval(load, 3000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  if (missing) {
    return (
      <Shell>
        <Notice tone="bad">This invoice does not exist.</Notice>
      </Shell>
    );
  }
  if (!invoice) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading invoice…</p>
      </Shell>
    );
  }

  const secondsLeft = Math.max(0, Math.floor((new Date(invoice.expires_at).getTime() - now) / 1000));
  const expired = invoice.status === "expired" || (invoice.status === "pending" && secondsLeft === 0);
  const settled = invoice.status !== "pending" && invoice.status !== "expired";

  return (
    <Shell>
      <div className="-mx-6 -mt-6 flex items-center justify-between gap-3 border-b border-line px-6 py-4">
        <p className="min-w-0 truncate font-semibold tracking-tight">{invoice.merchant.name}</p>
        {!settled && !expired && (
          <p className="shrink-0 rounded-full bg-agent-50 px-2.5 py-1 font-mono text-[11px] text-agent-800 ring-1 ring-agent-200 ring-inset">
            Expires in <span className="tabular-nums">{formatCountdown(secondsLeft)}</span>
          </p>
        )}
      </div>
      <div>
        <p className="text-sm text-muted">{invoice.description || "Amount due"}</p>
        <p className="mt-1 text-5xl font-semibold tracking-[-0.04em]">
          {invoice.amount} <span className="text-xl font-medium tracking-normal text-muted">{invoice.currency}</span>
        </p>
      </div>

      {settled ? (
        <Receipt invoice={invoice} />
      ) : expired ? (
        <Notice tone="bad">This invoice has expired. Go back to the merchant to start a new payment.</Notice>
      ) : (
        <>
          {step.name === "confirming" ? (
            <Notice>
              Payment sent{step.txHash && <> (<TxLink hash={step.txHash} />)</>}. Waiting for confirmation…
            </Notice>
          ) : (
            <WalletGate>
              {(wallet) => <PayActions invoice={invoice} wallet={wallet} step={step} setStep={setStep} />}
            </WalletGate>
          )}
          <MobileHandoff url={invoice.checkout_url} />
        </>
      )}

      <p className="text-center text-xs text-muted">
        Paid directly to <AddressLink address={invoice.merchant.address} /> on QDay Aevum testnet. DualPay never holds
        your funds.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="on-dark relative isolate flex flex-1 flex-col overflow-hidden bg-signal-600">
      <HeroBackdrop rosette="page" />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="space-y-5 rounded-3xl bg-surface p-6 shadow-lift">{children}</div>
        <Link href="/" className="tap mx-auto mt-6 flex items-center gap-2 text-xs text-white/80 hover:text-white">
          Powered by <Wordmark dark className="!text-sm" />
        </Link>
      </div>
    </main>
  );
}

function formatCountdown(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mmss = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

function PayActions({
  invoice,
  wallet,
  step,
  setStep,
}: {
  invoice: PublicInvoice;
  wallet: `0x${string}`;
  step: Step;
  setStep: (step: Step) => void;
}) {
  const { chain } = invoice;
  const router = chain.router;
  const token = chain.token;
  const amount = BigInt(chain.invoice.amount);
  const balance = useReadContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [wallet],
    chainId: AEVUM_CHAIN_ID,
    query: { refetchInterval: 5000 },
  });
  const busy = step.name === "working";
  const short = balance.data !== undefined && balance.data < amount;

  const chainInvoice = {
    id: chain.invoice.id as `0x${string}`,
    merchant: chain.invoice.merchant as `0x${string}`,
    amount,
    expiry: BigInt(chain.invoice.expiry),
  };

  async function attempt(action: () => Promise<string | undefined>) {
    try {
      setStep({ name: "confirming", txHash: await action() });
    } catch (err) {
      setStep({ name: "failed", text: errorMessage(err) });
    }
  }

  /** One signature, no gas: sign an EIP-3009 authorization and let DualPay relay it. */
  const payWithSignature = () =>
    attempt(async () => {
      setStep({ name: "working", text: "Sign the payment in your wallet…" });
      const { nonce } = await api<{ nonce: `0x${string}` }>(`/api/checkout/${invoice.id}/relay`);
      const validBefore = BigInt(chain.invoice.expiry);
      const signature = await signTypedData(wagmiConfig, {
        account: wallet,
        domain: tokenDomain(token),
        types: receiveWithAuthorizationTypes,
        primaryType: "ReceiveWithAuthorization",
        message: { from: wallet, to: router, value: amount, validAfter: 0n, validBefore, nonce },
      });
      parseSignature(signature); // fail early on a malformed wallet response
      setStep({ name: "working", text: "Submitting payment…" });
      const result = await api<{ tx_hash: string }>(`/api/checkout/${invoice.id}/relay`, {
        body: { from: wallet, valid_after: "0", valid_before: validBefore.toString(), signature },
      });
      return result.tx_hash;
    });

  /** Two transactions from the payer's own wallet: approve, then pay. */
  const payWithTransactions = () =>
    attempt(async () => {
      setStep({ name: "working", text: "Step 1 of 2: approve tUSD8 in your wallet…" });
      await ensureAllowance(token, wallet, router, amount);
      setStep({ name: "working", text: "Step 2 of 2: confirm the payment in your wallet…" });
      return sendAndWait({
        address: router,
        abi: routerAbi,
        functionName: "pay",
        args: [chainInvoice, chain.voucher as `0x${string}`],
      });
    });

  return (
    <div className="space-y-3">
      {short && (
        <Notice tone="bad">
          This wallet holds less than {invoice.amount} tUSD8. Get test tokens from the{" "}
          <a className="underline" href="https://faucet.qday.info/en" target="_blank" rel="noreferrer">
            QDay faucet
          </a>
          .
        </Notice>
      )}
      {step.name === "failed" && <Notice tone="bad">Payment failed: {step.text}</Notice>}
      {busy && <Notice>{step.text}</Notice>}
      <button className="btn w-full py-3.5 text-base" disabled={busy || short} onClick={payWithSignature}>
        Pay {invoice.amount} tUSD8
      </button>
      <p className="text-center text-xs text-muted">One signature. No gas needed.</p>
      <button className="btn-secondary w-full" disabled={busy || short} onClick={payWithTransactions}>
        Pay from my wallet instead (approve + pay, needs tQDAY for gas)
      </button>
    </div>
  );
}

function Receipt({ invoice }: { invoice: PublicInvoice }) {
  const refunded = invoice.status === "refunded" || invoice.status === "partially_refunded";
  const [countdown, setCountdown] = useState(REDIRECT_SECONDS);
  const returnUrl = invoice.return_url ? withParams(invoice.return_url, invoice) : null;
  const cancelled = useRef(false);

  useEffect(() => {
    if (!returnUrl || refunded) return;
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1 && !cancelled.current) window.location.assign(returnUrl);
        return Math.max(0, c - 1);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [returnUrl, refunded]);

  return (
    <div className="space-y-4">
      <Notice tone="ok">
        {refunded ? `Paid, then refunded (${invoice.refunded_amount} tUSD8 returned).` : "Payment received. Thank you!"}
      </Notice>
      {invoice.payment && (
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Receipt for</dt>
            <dd className="mono">{invoice.id}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Paid by</dt>
            <dd>{invoice.payment.payer && <AddressLink address={invoice.payment.payer} />}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Transaction</dt>
            <dd>
              <TxLink hash={invoice.payment.tx_hash} />
            </dd>
          </div>
        </dl>
      )}
      {returnUrl && (
        <a className="btn w-full" href={returnUrl} onClick={() => (cancelled.current = true)}>
          Return to {invoice.merchant.name}
          {!refunded && countdown > 0 && ` (${countdown})`}
        </a>
      )}
    </div>
  );
}

function withParams(returnUrl: string, invoice: PublicInvoice) {
  const url = new URL(returnUrl);
  url.searchParams.set("invoice_id", invoice.id);
  url.searchParams.set("status", invoice.status);
  return url.toString();
}

/** QR code and wallet deep links, to continue the payment in a mobile wallet's browser. */
function MobileHandoff({ url }: { url: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 180 }).then(setQr, () => setQr(null));
  }, [url]);
  const bare = url.replace(/^https?:\/\//, "");

  return (
    <details className="rounded-xl border border-line px-3 py-2 text-sm">
      <summary className="-mx-3 -my-2 cursor-pointer px-3 py-2.5 text-muted">Pay with a mobile wallet</summary>
      <div className="mt-3 flex flex-col items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt="QR code linking to this checkout page" width={180} height={180} />}
        <p className="text-center text-xs text-muted">Scan with your phone, or open this page in a wallet app:</p>
        <div className="flex flex-wrap justify-center gap-2">
          <a className="btn-secondary px-3 py-1.5 text-xs" href={`https://metamask.app.link/dapp/${bare}`}>
            Open in MetaMask
          </a>
          <a className="btn-secondary px-3 py-1.5 text-xs" href={`https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(url)}`}>
            Open in Trust Wallet
          </a>
        </div>
      </div>
    </details>
  );
}
