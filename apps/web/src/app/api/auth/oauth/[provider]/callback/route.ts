import { redirect } from "next/navigation";
import { sessionMerchant } from "@/server/auth";
import { ApiError } from "@/server/http";
import { finishOAuth, parseProvider } from "@/server/oauth";

/** Where Google or GitHub sends the browser back. Every outcome is a redirect to a page that explains it. */
export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  let target: string;
  try {
    target = await finishOAuth(parseProvider((await params).provider), new URL(request.url).searchParams);
  } catch (err) {
    if (!(err instanceof ApiError)) console.error(err);
    const code = err instanceof ApiError ? err.code : "oauth_failed";
    target = (await sessionMerchant()) ? `/dashboard/account?error=${code}` : `/login?error=${code}`;
  }
  redirect(target);
}
