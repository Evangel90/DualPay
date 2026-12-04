import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { __dualpaySql?: ReturnType<typeof postgres> };

function sql() {
  globalForDb.__dualpaySql ??= postgres(env.databaseUrl, { max: 10, onnotice: () => {} });
  return globalForDb.__dualpaySql;
}

export const db = drizzle({ client: sql(), schema });
export type Db = typeof db;
export { schema };
