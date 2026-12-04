// Creates a demo merchant with an API key, without the passkey ceremony.
//   pnpm --filter @dualpay/web seed -- "Demo Store" 0xPayoutAddress [webhookUrl]
import path from "node:path";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // rely on real environment variables
}

async function main() {
  const [name = "Demo Store", payoutAddress, webhookUrl] = process.argv.slice(2).filter((a) => a !== "--");
  const { getAddress, isAddress } = await import("viem");
  if (!payoutAddress || !isAddress(payoutAddress)) {
    throw new Error('usage: seed "<merchant name>" <payout address> [webhook url]');
  }
  const { db, schema } = await import("@/db/client");
  const { createApiKey } = await import("@/server/auth");
  const { randomId, randomSecret } = await import("@/server/crypto");

  const [merchant] = await db
    .insert(schema.merchants)
    .values({
      id: randomId("mer"),
      name,
      payoutAddress: getAddress(payoutAddress),
      webhookUrl: webhookUrl ?? null,
      webhookSecret: randomSecret("whsec"),
    })
    .returning();
  const { key } = await createApiKey(merchant.id, "Seed");
  console.log(JSON.stringify({ merchant_id: merchant.id, api_key: key, webhook_secret: merchant.webhookSecret }, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
