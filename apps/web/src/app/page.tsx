import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div>
        <p className="text-sm font-medium text-accent">DualPay · QDay Aevum testnet</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">One invoice. Payable by people and by agents.</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted">
          Create an invoice with one API call. A person pays it in the browser with their wallet; an AI agent pays the
          same invoice over HTTP 402. Funds settle in tUSD8 straight to your address — DualPay never holds them.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link className="btn" href="/signup">
          Create a merchant account
        </Link>
        <Link className="btn-secondary" href="/login">
          Sign in with passkey
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Human checkout", "Hosted page: connect, pay with one signature or approve + pay, get a receipt."],
          ["Agent checkout", "GET the pay URL, receive 402 with x402 requirements, retry with a signed payment."],
          ["On-chain limits", "Agent wallets with per-payment caps, daily limits and a merchant allowlist."],
        ].map(([title, body]) => (
          <div key={title} className="card">
            <h2 className="font-medium">{title}</h2>
            <p className="mt-1 text-sm text-muted">{body}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
