/** Runs once when the Next.js server starts: boots the indexer and webhook loops in-process. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.RUN_MIGRATIONS === "1") {
    // Used by the Docker image, which has no dev tooling to run migrations separately.
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const { db } = await import("@/db/client");
    await migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR ?? "drizzle" });
    console.log("[db] migrations applied");
  }
  const { env } = await import("@/lib/env");
  if (env.workerDisabled) return;
  if (!process.env.ROUTER_ADDRESS) {
    console.warn("[worker] ROUTER_ADDRESS is not set; indexer not started");
    return;
  }
  const { startWorker } = await import("@/server/worker");
  startWorker();
}
