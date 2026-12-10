import { parseSignature, type Address, type Hex } from "viem";
import { z } from "zod";
import { AEVUM_CHAIN_ID, erc20Abi, routerAbi } from "@/lib/chain";
import { env } from "@/lib/env";
import { parseAmount, formatAmount } from "@/lib/amount";
import type { Merchant } from "./auth";
import { publicClient, relayer } from "./chain";
import { ApiError } from "./http";

/**
 * Gasless refund setup. The merchant signs two EIP-712 messages in the browser:
 *   1. an EIP-2612 permit approving the router for a refund allowance (tUSD8), and
 *   2. a RefundOperator authorisation letting the DualPay relayer trigger refunds (DualPayRouter).
 * The relayer submits both and pays the gas, so the payout wallet never needs tQDAY.
 */

function requireRelayer() {
  const relay = relayer();
  if (!relay) throw new ApiError(503, "relayer_unavailable", "This server has no relayer key configured");
  return relay;
}

/** What the browser needs to show the current state and build the two messages. */
export async function refundSetupStatus(merchant: Merchant) {
  const relay = requireRelayer();
  const client = publicClient();
  const owner = merchant.payoutAddress as Address;
  const [isOperator, allowance, permitNonce, operatorNonce] = await Promise.all([
    client.readContract({ address: env.routerAddress, abi: routerAbi, functionName: "isRefundOperator", args: [owner, relay.account.address] }),
    client.readContract({ address: env.tokenAddress, abi: erc20Abi, functionName: "allowance", args: [owner, env.routerAddress] }),
    client.readContract({ address: env.tokenAddress, abi: erc20Abi, functionName: "nonces", args: [owner] }),
    client.readContract({ address: env.routerAddress, abi: routerAbi, functionName: "nonces", args: [owner] }),
  ]);
  return {
    payout_address: owner,
    enabled: isOperator && allowance > 0n,
    is_operator: isOperator,
    allowance: formatAmount(allowance),
    operator: relay.account.address,
    router: env.routerAddress,
    token: env.tokenAddress,
    chain_id: AEVUM_CHAIN_ID,
    permit_nonce: permitNonce.toString(),
    operator_nonce: operatorNonce.toString(),
  };
}

const enableSchema = z.object({
  allowance: z.string(),
  deadline: z.coerce.number().int().positive(),
  permit_signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
  // Omitted when the relayer is already an operator and only the allowance is topped up.
  operator_signature: z
    .string()
    .regex(/^0x[0-9a-fA-F]+$/)
    .optional(),
});

async function submit(label: string, run: () => Promise<Hex>) {
  let hash: Hex;
  try {
    hash = await run();
  } catch (err) {
    const e = err as Error & { shortMessage?: string; cause?: { data?: { errorName?: string } } };
    throw new ApiError(400, "signature_rejected", `${label} was rejected: ${e.shortMessage ?? e.message}`, {
      contract_error: e.cause?.data?.errorName ?? null,
    });
  }
  const receipt = await publicClient().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new ApiError(502, "transaction_failed", `${label} transaction failed`, { tx_hash: hash });
  return hash;
}

export async function enableRefunds(merchant: Merchant, raw: unknown) {
  const input = enableSchema.parse(raw);
  const relay = requireRelayer();
  const client = publicClient();
  const owner = merchant.payoutAddress as Address;
  let value: bigint;
  try {
    value = parseAmount(input.allowance);
  } catch (err) {
    throw new ApiError(400, "invalid_request", (err as Error).message);
  }
  if (input.deadline * 1000 < Date.now()) throw new ApiError(400, "signature_expired", "The signatures expired. Sign again.");
  const deadline = BigInt(input.deadline);
  const txs: Hex[] = [];

  const { v, r, s, yParity } = parseSignature(input.permit_signature as Hex);
  txs.push(
    await submit("The allowance signature", async () => {
      const { request } = await client.simulateContract({
        account: relay.account,
        address: env.tokenAddress,
        abi: erc20Abi,
        functionName: "permit",
        args: [owner, env.routerAddress, value, deadline, Number(v ?? BigInt(yParity + 27)), r, s],
      });
      return relay.wallet.writeContract(request);
    }),
  );

  if (input.operator_signature) {
    txs.push(
      await submit("The refund authorisation", async () => {
        const { request } = await client.simulateContract({
          account: relay.account,
          address: env.routerAddress,
          abi: routerAbi,
          functionName: "setRefundOperatorWithSig",
          args: [owner, relay.account.address, true, deadline, input.operator_signature as Hex],
        });
        return relay.wallet.writeContract(request);
      }),
    );
  }
  return { ...(await refundSetupStatus(merchant)), tx_hashes: txs };
}
