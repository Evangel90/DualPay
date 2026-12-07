import { redirect } from "next/navigation";
import { requireSession } from "@/server/auth";
import { ApiError, route } from "@/server/http";
import { parseProvider, startOAuth, unlinkAccount } from "@/server/oauth";

type Context = { params: Promise<{ provider: string }> };

/** Sends the browser to Google or GitHub. `?intent=link` links the provider to the signed-in account instead. */
export async function GET(request: Request, { params }: Context) {
  const intent = new URL(request.url).searchParams.get("intent") === "link" ? "link" : "login";
  let target: string;
  try {
    target = await startOAuth(parseProvider((await params).provider), intent);
  } catch (err) {
    const code = err instanceof ApiError ? err.code : "oauth_failed";
    target = intent === "link" ? `/dashboard/account?error=${code}` : `/login?error=${code}`;
  }
  redirect(target);
}

/** Unlinks the provider from the signed-in account. */
export const DELETE = route(async (_request: Request, { params }: Context) => {
  const merchant = await requireSession();
  await unlinkAccount(merchant.id, parseProvider((await params).provider));
  return new Response(null, { status: 204 });
});
