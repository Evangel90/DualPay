import { eq } from "drizzle-orm";
import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { env } from "@/lib/env";
import { requireSession, type Merchant } from "@/server/auth";
import { relayer } from "@/server/chain";
import { readJson, route } from "@/server/http";
import { privyIdentity, requireOwnWallet } from "@/server/privy";

function view(merchant: Merchant) {
  return {
    id: merchant.id,
    name: merchant.name,
    payout_address: merchant.payoutAddress,
    router: env.routerAddress,
    token: env.tokenAddress,
    agent_wallet_factory: env.agentWalletFactoryAddress ?? null,
    relayer: relayer()?.account.address ?? null,
  };
}

export const GET = route(async () => Response.json(view(await requireSession())));

const patchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  payout_address: z
    .string()
    .refine((v) => isAddress(v), "payout_address must be a valid EVM address")
    .optional(),
});

/** Changing the payout address only affects invoices created afterwards. It must be one of the merchant's own wallets. */
export const PATCH = route(async (request: Request) => {
  const merchant = await requireSession();
  const input = patchSchema.parse(await readJson(request));
  let payoutAddress = merchant.payoutAddress;
  if (input.payout_address) {
    // Refunds are signed by the payout wallet, so it has to be one the merchant controls.
    payoutAddress = merchant.privyUserId
      ? requireOwnWallet(await privyIdentity(merchant.privyUserId), input.payout_address)
      : getAddress(input.payout_address);
  }
  const [updated] = await db
    .update(schema.merchants)
    .set({
      name: input.name ?? merchant.name,
      payoutAddress,
    })
    .where(eq(schema.merchants.id, merchant.id))
    .returning();
  return Response.json(view(updated));
});
