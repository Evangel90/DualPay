import type { Abi } from "viem";
import { readContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { AEVUM_CHAIN_ID, erc20Abi } from "./chain";
import { wagmiConfig } from "./wagmi";

interface WriteArgs {
  address: `0x${string}`;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
}

/** Sends a transaction from the connected wallet and waits for it to be mined. */
export async function sendAndWait(args: WriteArgs): Promise<`0x${string}`> {
  // The loose WriteArgs shape is cast once here; call sites stay simple.
  const hash = await writeContract(wagmiConfig, { ...args, chainId: AEVUM_CHAIN_ID } as never);
  const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId: AEVUM_CHAIN_ID });
  if (receipt.status !== "success") throw new Error("Transaction reverted");
  return hash;
}

/** Approves `spender` for `amount` unless the current allowance already covers it. */
export async function ensureAllowance(
  token: `0x${string}`,
  owner: `0x${string}`,
  spender: `0x${string}`,
  amount: bigint,
): Promise<void> {
  const allowance = await readContract(wagmiConfig, {
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, spender],
    chainId: AEVUM_CHAIN_ID,
  });
  if (allowance >= amount) return;
  await sendAndWait({ address: token, abi: erc20Abi, functionName: "approve", args: [spender, amount] });
}
