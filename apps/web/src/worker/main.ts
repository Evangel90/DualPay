// Standalone worker, for running the indexer and webhook loops outside the web process:
//   DISABLE_WORKER=1 on the web service, then `pnpm worker`.
import path from "node:path";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

import("@/server/worker").then(({ startWorker }) => startWorker());
