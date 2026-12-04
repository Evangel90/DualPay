import { serve } from "@hono/node-server";

try {
  process.loadEnvFile(".env");
} catch {
  // rely on real environment variables
}

const { app } = await import("./app.js");
const { config } = await import("./config.js");
serve({ fetch: app.fetch, port: config.port }, () => console.log(`DualPay Shopify app on :${config.port}`));
