import type { Metadata } from "next";
import { PrivyAuth } from "@/components/site/PrivyAuth";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return <PrivyAuth mode="login" />;
}
