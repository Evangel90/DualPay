import { X402_NETWORK } from "@/lib/chain";
import { ApiError, route } from "@/server/http";
import { getPublicInvoice } from "@/server/invoices";
import {
  decodePayment,
  encodeHeader,
  HEADER_PAYMENT,
  HEADER_REQUIRED,
  HEADER_RESPONSE,
  paymentRequirements,
  receiptBody,
  settlePayment,
} from "@/server/x402";

/**
 * GET /v1/invoices/:id/pay — the agent checkout. No API key: whoever holds the URL may pay.
 *
 *   no payment header        -> 402 + PAYMENT-REQUIRED (x402 payment requirements)
 *   valid PAYMENT-SIGNATURE  -> settles on-chain, 200 + receipt + PAYMENT-RESPONSE
 *   already paid             -> 200 + receipt
 *   expired                  -> 410
 */
export const GET = route(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { invoice, merchant } = await getPublicInvoice(id);
  const paymentHeader = request.headers.get(HEADER_PAYMENT) ?? request.headers.get("X-PAYMENT");

  const settled = invoice.status !== "pending" && invoice.status !== "expired";
  if (settled && !paymentHeader) return Response.json(receiptBody(invoice, merchant.name));
  if (invoice.status === "expired" || (invoice.status === "pending" && invoice.expiresAt.getTime() < Date.now())) {
    throw new ApiError(410, "invoice_expired", "This invoice has expired");
  }

  const paymentRequired = async (error?: string, extraBody?: Record<string, unknown>, failure?: Record<string, unknown>) => {
    const requirements = await paymentRequirements(invoice, merchant.name, error);
    const headers = new Headers({ [HEADER_REQUIRED]: encodeHeader(requirements), "cache-control": "no-store" });
    if (failure) headers.set(HEADER_RESPONSE, encodeHeader(failure));
    // x402 v2 puts protocol data in headers; the body repeats it for clients that only read JSON.
    return Response.json({ ...requirements, ...extraBody }, { status: 402, headers });
  };

  if (!paymentHeader) return paymentRequired();

  try {
    const payment = decodePayment(paymentHeader);
    const settlement = await settlePayment(invoice, payment);
    const { invoice: paid } = await getPublicInvoice(id);
    return Response.json(receiptBody(paid, merchant.name), {
      headers: {
        [HEADER_RESPONSE]: encodeHeader({
          success: true,
          transaction: settlement.transaction,
          network: X402_NETWORK,
          payer: settlement.payer,
          amount: invoice.amount.toString(),
        }),
      },
    });
  } catch (err) {
    // Payment problems come back as 402 so the agent can correct and retry.
    if (err instanceof ApiError && err.status < 500 && err.status !== 409 && err.status !== 410) {
      return paymentRequired(
        err.message,
        { error_code: err.code, ...err.extra },
        { success: false, errorReason: err.code, transaction: (err.extra?.transaction as string) ?? "", network: X402_NETWORK },
      );
    }
    throw err;
  }
});
