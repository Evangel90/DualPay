import { createPublicClient, webSocket } from "viem";
import { aevum } from "@/lib/chain";
import { env } from "@/lib/env";
import { indexOnce } from "./indexer";
import { deliverDueWebhooks } from "./webhooks";

const POLL_INTERVAL_MS = 4_000;
const WEBHOOK_INTERVAL_MS = 2_000;

const state = globalThis as unknown as { __dualpayWorker?: boolean };

/**
 * Starts the background loops: chain indexer and webhook delivery.
 * The indexer is woken by new-block notifications over WebSocket; a timer polls as well,
 * so indexing continues when the socket is down.
 */
export function startWorker(): void {
  if (state.__dualpayWorker) return;
  state.__dualpayWorker = true;

  let running = false;
  let again = false;
  const tick = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        while (await indexOnce()) {
          // catch up
        }
      } while (again);
    } catch (err) {
      console.error("[indexer]", err instanceof Error ? err.message : err);
    } finally {
      running = false;
    }
  };

  setInterval(tick, POLL_INTERVAL_MS);
  void tick();

  try {
    const ws = createPublicClient({
      chain: aevum,
      transport: webSocket(env.wsUrl, { reconnect: { attempts: Number.MAX_SAFE_INTEGER, delay: 5_000 } }),
    });
    ws.watchBlockNumber({
      emitOnBegin: false,
      onBlockNumber: () => void tick(),
      onError: (err) => console.warn("[indexer] websocket error, polling continues:", err.message),
    });
  } catch (err) {
    console.warn("[indexer] websocket unavailable, polling only:", err);
  }

  let delivering = false;
  setInterval(async () => {
    if (delivering) return;
    delivering = true;
    try {
      await deliverDueWebhooks();
    } catch (err) {
      console.error("[webhooks]", err instanceof Error ? err.message : err);
    } finally {
      delivering = false;
    }
  }, WEBHOOK_INTERVAL_MS);

  console.log(`[worker] indexing ${env.routerAddress} (confirmations: ${env.confirmations})`);
}
