import { getAddress, isAddress, isHex, parseSignature, verifyTypedData, type Hex } from "viem";
import { z } from "zod";
import { erc20Abi, receiveWithAuthorizationTypes, routerAbi, tokenDomain } from "@/lib/chain";
import { env } from "@/lib/env";
import { publicClient, relayer } from "./chain";
import { ApiError } from "./http";
import { chainInvoiceOf, getPublicInvoice, markInvoicePaid, type InvoiceRow } from "./invoices";

/**
 * An EIP-3009 ReceiveWithAuthorization signed by the payer:
 *   from = payer, to = router, value = invoice amount, nonce = router.invoiceDigest(invoice).
 */
export const authorizationSchema = z.object({
  from: z.string().refine((v) => isAddress(v), "from must be an address"),
  valid_after: z.coerce.bigint().nonnegative(),
  valid_before: z.coerce.bigint().positive(),
  signature: z.string().refine((v) => isHex(v) && v.length === 132, "signature must be a 65-byte hex string"),
});
export type Authorization = z.infer<typeof authorizationSchema>;

export async function invoiceDigest(invoice: InvoiceRow): Promise<Hex> {
  return publicClient().readContract({
    address: env.routerAddress,
    abi: routerAbi,
    functionName: "invoiceDigest",
    args: [chainInvoiceOf(invoice)],
  });
}

const inFlight = new Set<string>();

/**
 * Verifies a payer's signed authorization and settles the invoice through the router,
 * with the relayer paying gas. Returns once the transaction is mined.
 */
export async function settleWithAuthorization(invoiceId: string, auth: Authorization) {
  const { invoice } = await getPublicInvoice(invoiceId);
  if (invoice.status !== "pending") {
    throw new ApiError(409, "invoice_not_payable", `Invoice is ${invoice.status}`);
  }
  const now = BigInt(Math.floor(Date.now() / 1000));
  const chainInvoice = chainInvoiceOf(invoice);
  if (chainInvoice.expiry < now) throw new ApiError(409, "invoice_expired", "Invoice has expired");
  if (auth.valid_after >= now) throw new ApiError(400, "authorization_not_yet_valid", "valid_after is in the future");
  if (auth.valid_before <= now + 5n) throw new ApiError(400, "authorization_expired", "valid_before has passed");

  const relay = relayer();
  if (!relay) throw new ApiError(503, "relayer_unavailable", "This server has no relayer key configured");
  const client = publicClient();
  const payer = getAddress(auth.from);
  const signature = auth.signature as Hex;
  const digest = await invoiceDigest(invoice);

  const signedByPayer = await verifyTypedData({
    address: payer,
    domain: tokenDomain(env.tokenAddress),
    types: receiveWithAuthorizationTypes,
    primaryType: "ReceiveWithAuthorization",
    message: {
      from: payer,
      to: env.routerAddress,
      value: invoice.amount,
      validAfter: auth.valid_after,
      validBefore: auth.valid_before,
      nonce: digest,
    },
    signature,
  });
  if (!signedByPayer) {
    throw new ApiError(
      400,
      "invalid_signature",
      "Signature does not match. Sign ReceiveWithAuthorization with to = router, value = invoice amount and nonce = the invoice digest.",
    );
  }
  const balance = await client.readContract({
    address: env.tokenAddress,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [payer],
  });
  if (balance < invoice.amount) throw new ApiError(402, "insufficient_funds", "Payer does not hold enough tUSD8");

  if (inFlight.has(invoice.id)) throw new ApiError(409, "payment_in_progress", "A payment for this invoice is being settled");
  inFlight.add(invoice.id);
  try {
    const { v, r, s, yParity } = parseSignature(signature);
    const { request } = await client
      .simulateContract({
        account: relay.account,
        address: env.routerAddress,
        abi: routerAbi,
        functionName: "payWithAuthorization",
        args: [
          chainInvoice,
          invoice.voucher as Hex,
          payer,
          auth.valid_after,
          auth.valid_before,
          Number(v ?? (yParity === 0 ? 27n : 28n)),
          r,
          s,
        ],
      })
      .catch((err: Error & { shortMessage?: string }) => {
        throw new ApiError(400, "settlement_rejected", err.shortMessage ?? err.message);
      });
    const txHash = await relay.wallet.writeContract(request);
    const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 60_000 });
    if (receipt.status !== "success") {
      throw new ApiError(502, "settlement_failed", "Settlement transaction reverted", { tx_hash: txHash });
    }
    const block = await client.getBlock({ blockNumber: receipt.blockNumber });
    // Mark paid now; the indexer would reach the same result after its confirmation delay.
    await markInvoicePaid({
      chainInvoiceId: invoice.chainInvoiceId,
      payer,
      txHash,
      paidAt: new Date(Number(block.timestamp) * 1000),
    });
    return { txHash, payer, blockNumber: receipt.blockNumber };
  } finally {
    inFlight.delete(invoice.id);
  }
}
