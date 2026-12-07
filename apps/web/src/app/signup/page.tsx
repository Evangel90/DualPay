import type { Metadata } from "next";
import { enabledProviders } from "@/server/oauth";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default function SignupPage() {
  return <SignupForm providers={enabledProviders()} />;
}
