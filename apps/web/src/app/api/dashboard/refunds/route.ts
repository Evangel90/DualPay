import { requireSession } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { enableRefunds, refundSetupStatus } from "@/server/refundSetup";

/** Whether the relayer may refund from the payout address, and what to sign to enable it. */
export const GET = route(async () => Response.json(await refundSetupStatus(await requireSession())));

/** Submits the merchant's signed permit and refund authorisation; the relayer pays the gas. */
export const POST = route(async (request: Request) =>
  Response.json(await enableRefunds(await requireSession(), await readJson(request))),
);
