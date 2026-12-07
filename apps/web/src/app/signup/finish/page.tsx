import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pendingSignup, PROVIDER_LABEL } from "@/server/oauth";
import { FinishSignupForm } from "./FinishSignupForm";

export const metadata: Metadata = { title: "Finish creating your account" };
export const dynamic = "force-dynamic";

/** After Google or GitHub, a new merchant picks a store name and payout address. */
export default async function FinishSignupPage() {
  const identity = await pendingSignup();
  if (!identity) redirect("/signup");
  return (
    <FinishSignupForm
      providerLabel={PROVIDER_LABEL[identity.provider]}
      email={identity.email}
      suggestedName={identity.name ?? ""}
    />
  );
}
