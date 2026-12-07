import type { Metadata } from "next";
import { authErrorMessage } from "@/components/site/SocialButtons";
import { enabledProviders } from "@/server/oauth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return <LoginForm providers={enabledProviders()} initialError={authErrorMessage(error)} />;
}
