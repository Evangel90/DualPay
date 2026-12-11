import { requireSession } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { withdraw, withdrawalOverview } from "@/server/withdrawals";

/** Payout wallet balance and recent withdrawals. */
export const GET = route(async () => Response.json(await withdrawalOverview(await requireSession())));

/** Submits a withdrawal the payout wallet signed (EIP-3009); the relayer pays the gas. */
export const POST = route(async (request: Request) =>
  Response.json(await withdraw(await requireSession(), await readJson(request)), { status: 201 }),
);
