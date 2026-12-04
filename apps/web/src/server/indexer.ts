import { eq } from "drizzle-orm";
import { parseEventLogs } from "viem";
import { db, schema } from "@/db/client";
import { routerAbi } from "@/lib/chain";
import { env } from "@/lib/env";
import { publicClient } from "./chain";
import { applyRefundEvent, expireInvoices, markInvoicePaid } from "./invoices";

const MAX_BLOCK_RANGE = 2_000n;

async function readState(key: string): Promise<string | undefined> {
  const [row] = await db.select().from(schema.indexerState).where(eq(schema.indexerState.key, key));
  return row?.value;
}

async function writeState(key: string, value: string): Promise<void> {
  await db
    .insert(schema.indexerState)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.indexerState.key, set: { value } });
}

/**
 * Processes router events up to `head - confirmations` and expires overdue invoices.
 * Returns true if more blocks are waiting, so the caller can run again immediately.
 */
export async function indexOnce(): Promise<boolean> {
  const client = publicClient();
  const cursorKey = `cursor:${env.routerAddress.toLowerCase()}`;
  const head = await client.getBlockNumber();
  const safeHead = head - env.confirmations;

  const stored = await readState(cursorKey);
  // First run: start at the deployment block if known, otherwise at the current safe head.
  const last = stored !== undefined ? BigInt(stored) : (env.routerDeployBlock ?? safeHead) - 1n;
  if (safeHead <= last) return false;

  const fromBlock = last + 1n;
  const toBlock = safeHead - fromBlock > MAX_BLOCK_RANGE ? fromBlock + MAX_BLOCK_RANGE : safeHead;

  const rawLogs = await client.getLogs({ address: env.routerAddress, fromBlock, toBlock });
  const logs = parseEventLogs({ abi: routerAbi, logs: rawLogs });

  const blockTimes = new Map<bigint, Date>();
  const timeOf = async (blockNumber: bigint) => {
    let time = blockTimes.get(blockNumber);
    if (!time) {
      const block = await client.getBlock({ blockNumber });
      time = new Date(Number(block.timestamp) * 1000);
      blockTimes.set(blockNumber, time);
    }
    return time;
  };

  for (const log of logs) {
    if (log.eventName === "InvoicePaid") {
      await markInvoicePaid({
        chainInvoiceId: log.args.invoiceId,
        payer: log.args.payer,
        txHash: log.transactionHash,
        paidAt: await timeOf(log.blockNumber),
      });
    } else if (log.eventName === "InvoiceRefunded") {
      await applyRefundEvent({
        chainInvoiceId: log.args.invoiceId,
        amount: log.args.amount,
        txHash: log.transactionHash,
        logIndex: log.logIndex,
      });
    }
  }

  await writeState(cursorKey, toBlock.toString());
  await expireInvoices(await timeOf(toBlock));
  return toBlock < safeHead;
}
