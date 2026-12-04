import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { env } from "@/lib/env";
import { createApiKey } from "./auth";
import { randomId, randomSecret, seal, unseal } from "./crypto";
import { ApiError } from "./http";

type CredentialTransports = Parameters<typeof verifyAuthenticationResponse>[0]["credential"]["transports"];

const CHALLENGE_COOKIE = "dp_webauthn";
const CHALLENGE_TTL_MS = 5 * 60_000;

const rp = () => {
  const url = new URL(env.appUrl);
  return { id: url.hostname, origin: url.origin, name: "DualPay" };
};

interface PendingCeremony {
  challenge: string;
  exp: number;
  signup?: { merchantId: string; name: string; payoutAddress: string };
}

async function rememberCeremony(pending: Omit<PendingCeremony, "exp">) {
  (await cookies()).set(CHALLENGE_COOKIE, seal(env.sessionSecret, { ...pending, exp: Date.now() + CHALLENGE_TTL_MS }), {
    httpOnly: true,
    sameSite: "strict",
    path: "/api/auth",
    maxAge: CHALLENGE_TTL_MS / 1000,
  });
}

async function takeCeremony(): Promise<PendingCeremony> {
  const jar = await cookies();
  const pending = unseal<PendingCeremony>(env.sessionSecret, jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
  if (!pending || pending.exp < Date.now()) {
    throw new ApiError(400, "challenge_expired", "The passkey prompt expired. Try again.");
  }
  return pending;
}

export const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  payout_address: z.string().refine((v) => isAddress(v), "payout_address must be a valid EVM address"),
});

export async function beginSignup(rawInput: unknown) {
  const input = signupSchema.parse(rawInput);
  const merchantId = randomId("mer");
  const options = await generateRegistrationOptions({
    rpName: rp().name,
    rpID: rp().id,
    userName: input.name,
    userID: new TextEncoder().encode(merchantId),
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await rememberCeremony({
    challenge: options.challenge,
    signup: { merchantId, name: input.name, payoutAddress: getAddress(input.payout_address) },
  });
  return options;
}

/** Verifies the new passkey, then creates the merchant and its first API key. */
export async function finishSignup(response: RegistrationResponseJSON) {
  const pending = await takeCeremony();
  if (!pending.signup) throw new ApiError(400, "invalid_request", "No signup in progress");
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: pending.challenge,
    expectedOrigin: rp().origin,
    expectedRPID: rp().id,
    requireUserVerification: false,
  }).catch((err: Error) => {
    throw new ApiError(400, "passkey_rejected", err.message);
  });
  if (!verification.verified || !verification.registrationInfo) {
    throw new ApiError(400, "passkey_rejected", "Passkey registration could not be verified");
  }
  const { credential } = verification.registrationInfo;
  const { merchantId, name, payoutAddress } = pending.signup;

  await db.transaction(async (tx) => {
    await tx.insert(schema.merchants).values({
      id: merchantId,
      name,
      payoutAddress,
      webhookSecret: randomSecret("whsec"),
    });
    await tx.insert(schema.passkeys).values({
      credentialId: credential.id,
      merchantId,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      transports: credential.transports?.join(",") ?? null,
    });
  });
  const { key } = await createApiKey(merchantId, "Default");
  return { merchantId, apiKey: key };
}

export async function beginLogin() {
  // No allowCredentials: the browser offers any passkey stored for this site.
  const options = await generateAuthenticationOptions({ rpID: rp().id, userVerification: "preferred" });
  await rememberCeremony({ challenge: options.challenge });
  return options;
}

export async function finishLogin(response: AuthenticationResponseJSON): Promise<string> {
  const pending = await takeCeremony();
  const [passkey] = await db.select().from(schema.passkeys).where(eq(schema.passkeys.credentialId, response.id));
  if (!passkey) throw new ApiError(401, "unknown_passkey", "This passkey is not registered");
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: pending.challenge,
    expectedOrigin: rp().origin,
    expectedRPID: rp().id,
    requireUserVerification: false,
    credential: {
      id: passkey.credentialId,
      publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
      counter: passkey.counter,
      transports: passkey.transports?.split(",") as CredentialTransports,
    },
  }).catch((err: Error) => {
    throw new ApiError(401, "passkey_rejected", err.message);
  });
  if (!verification.verified) throw new ApiError(401, "passkey_rejected", "Passkey could not be verified");
  await db
    .update(schema.passkeys)
    .set({ counter: verification.authenticationInfo.newCounter })
    .where(eq(schema.passkeys.credentialId, passkey.credentialId));
  return passkey.merchantId;
}
