import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

async function main() {
  const url = process.env.DATABASE_URL || "postgres://dualpay:dualpay@localhost:5433/dualpay";
  const client = postgres(url, { max: 1 });
  await migrate(drizzle({ client }), {
    migrationsFolder: process.env.MIGRATIONS_DIR || path.resolve(process.cwd(), "drizzle"),
  });
  await client.end();
  console.log("migrations applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
