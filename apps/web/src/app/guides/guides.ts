/** The guides at /guides/<slug>, in reading order. Each one's text is src/content/guides/<slug>.md. */
export const GUIDES = [
  {
    slug: "shopify",
    group: "Stores",
    title: "Shopify",
    summary: "Add a tUSD8 payment method to your Shopify store, with a pay link on every order.",
    source: "apps/shopify",
  },
  {
    slug: "woocommerce",
    group: "Stores",
    title: "WooCommerce",
    summary: "Install the plugin and take tUSD8 at your WooCommerce checkout.",
    source: "plugins/woocommerce",
  },
  {
    slug: "payment-links",
    group: "No code",
    title: "Payment links",
    summary: "Create an invoice in the dashboard and share the link or QR code.",
    source: "apps/web",
  },
  {
    slug: "ai-agents",
    group: "AI agents",
    title: "AI agents",
    summary: "Let an agent pay invoices with the SDK or the MCP server.",
    source: "packages/mcp",
  },
  {
    slug: "agent-wallets",
    group: "AI agents",
    title: "Agent spending limits",
    summary: "Give an agent a wallet with a cap, a daily limit and a merchant allowlist.",
    source: "contracts/src/AgentWallet.sol",
  },
] as const;

export type Guide = (typeof GUIDES)[number];

export const findGuide = (slug: string) => GUIDES.find((g) => g.slug === slug);
