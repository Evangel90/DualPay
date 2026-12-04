/** Runs once when the Next.js server starts: boots the indexer and webhook loops in-process. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  if (env.workerDisabled) return;
  if (!process.env.ROUTER_ADDRESS) {
    console.warn("[worker] ROUTER_ADDRESS is not set; indexer not started");
    return;
  }
  const { startWorker } = await import("@/server/worker");
  startWorker();
}
