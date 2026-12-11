/**
 * The DualPay mark: two doors into one tile, a round one (a person) and a square one (an agent). The tile takes the
 * text colour; the doors take `check` (white by default; on dark surfaces pass dark doors with a light tile).
 */
export function LogoMark({ className = "h-6 w-6", check = "white" }: { className?: string; check?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <circle cx="11" cy="16" r="4.5" fill={check} />
      <rect x="17.5" y="11.5" width="9" height="9" rx="2" fill={check} />
    </svg>
  );
}

/** Mark and name together, as the header and footer show them. */
export function Wordmark({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.03em] ${dark ? "text-white" : "text-ink"} ${className}`}>
      <LogoMark className="h-7 w-7" check={dark ? "var(--color-signal-600)" : "white"} />
      DualPay
    </span>
  );
}
