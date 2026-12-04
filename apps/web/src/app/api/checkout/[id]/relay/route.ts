import { explorerTx } from "@/lib/chain";
import { readJson, route } from "@/server/http";
import { authorizationSchema, invoiceDigest, settleWithAuthorization } from "@/server/settle";
import { getPublicInvoice } from "@/server/invoices";

type Ctx = { params: Promise<{ id: string }> };

/** GET — the digest the payer must use as the EIP-3009 nonce. */
export const GET = route(async (_request: Request, ctx: Ctx) => {
  const { invoice } = await getPublicInvoice((await ctx.params).id);
  return Response.json({ nonce: await invoiceDigest(invoice) });
});

/** POST — single-signature payment from the hosted checkout; the relayer pays gas. */
export const POST = route(async (request: Request, ctx: Ctx) => {
  const auth = authorizationSchema.parse(await readJson(request));
  const { txHash } = await settleWithAuthorization((await ctx.params).id, auth);
  return Response.json({ tx_hash: txHash, explorer_url: explorerTx(txHash) });
});
