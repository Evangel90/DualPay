/** Privy is configured when its public app ID is set. Without it the sign-in pages explain what is missing. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "";
export const PRIVY_ENABLED = PRIVY_APP_ID.length > 0;
