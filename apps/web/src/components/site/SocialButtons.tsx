import type { Provider } from "@/server/oauth";

/** What each sign-in error code in `?error=` means, in the interface's words. */
export const AUTH_ERRORS: Record<string, string> = {
  oauth_cancelled: "Sign-in was cancelled. Choose a way to sign in to try again.",
  oauth_state: "The sign-in took too long or was started in another tab. Try again.",
  provider_disabled: "That sign-in option isn't set up on this server.",
  unknown_provider: "That sign-in option isn't available.",
  provider_error: "Google or GitHub couldn't be reached. Try again in a moment.",
  oauth_taken: "That Google or GitHub account already signs in to another DualPay account.",
  signup_expired: "Your sign-up took longer than 15 minutes. Start again.",
  oauth_failed: "Sign-in failed. Try again.",
  unauthenticated: "Sign in first, then link the account.",
};

export function authErrorMessage(code: string | string[] | undefined): string | null {
  if (typeof code !== "string") return null;
  return AUTH_ERRORS[code] ?? AUTH_ERRORS.oauth_failed;
}

export function GoogleMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

export function GitHubMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/** "Google", "Google or GitHub": the configured providers as words. */
export function providerNames(providers: Provider[]): string {
  const names = providers.map((p) => LABEL[p]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "");
}

export const PROVIDER_MARK = { google: GoogleMark, github: GitHubMark } as const;
const LABEL = { google: "Google", github: "GitHub" } as const;

/**
 * "Continue with Google / GitHub", then a divider before the passkey option. Plain links, because each one is a
 * full-page trip to the provider. Renders nothing when no provider is set up.
 */
export function SocialButtons({ providers }: { providers: Provider[] }) {
  if (providers.length === 0) return null;
  return (
    <div className="space-y-3">
      {providers.map((p) => {
        const Mark = PROVIDER_MARK[p];
        return (
          <a key={p} href={`/api/auth/oauth/${p}`} className="btn-secondary w-full py-3 text-[15px]">
            <Mark />
            Continue with {LABEL[p]}
          </a>
        );
      })}
      <div className="flex items-center gap-3 pt-1 text-xs text-muted" role="separator">
        <span className="h-px flex-1 bg-line" />
        or use a passkey
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
