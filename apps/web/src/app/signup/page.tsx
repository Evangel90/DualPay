import type { Metadata } from "next";
import { PrivyAuth } from "@/components/site/PrivyAuth";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return <PrivyAuth mode="signup" />;
}
