import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const merchants = pgTable("merchants", {
  id: text("id").primaryKey(), // mer_...
  name: text("name").notNull(),
  payoutAddress: text("payout_address").notNull(),
  webhookUrl: text("webhook_url"),
  webhookSecret: text("webhook_secret").notNull(), // whsec_...; shown in the dashboard
  // The Privy user who signs in to this account. Null only for accounts created before Privy.
  privyUserId: text("privy_user_id").unique(),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(), // sha256 of the cookie value
  merchantId: text("merchant_id").notNull().references(() => merchants.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(), // key_...
    merchantId: text("merchant_id").notNull().references(() => merchants.id, { onDelete: "cascade" }),
    label: text("label").notNull().default(""),
    prefix: text("prefix").notNull(), // first characters, for display only
    keyHash: text("key_hash").notNull(), // sha256 of the full key; the key itself is never stored
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** Set on revoke or rotate. A rotated key keeps working until this time passes. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("api_keys_hash_idx").on(t.keyHash)],
);

export type InvoiceStatus = "pending" | "paid" | "expired" | "partially_refunded" | "refunded";

export const invoices = pgTable(
  "invoices",
  {
    id: text("id").primaryKey(), // inv_...
    chainInvoiceId: text("chain_invoice_id").notNull(), // bytes32 = keccak256(id)
    merchantId: text("merchant_id").notNull().references(() => merchants.id),
    merchantAddress: text("merchant_address").notNull(), // payout address at creation time
    amount: bigint("amount", { mode: "bigint" }).notNull(), // tUSD8 base units (6 decimals)
    description: text("description"),
    metadata: jsonb("metadata").$type<Record<string, string>>().notNull().default({}),
    returnUrl: text("return_url"),
    status: text("status").$type<InvoiceStatus>().notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    voucher: text("voucher").notNull(), // server signature the router checks
    payer: text("payer"),
    txHash: text("tx_hash"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    refundedAmount: bigint("refunded_amount", { mode: "bigint" }).notNull().default(sql`0`),
    idempotencyKey: text("idempotency_key"),
    requestHash: text("request_hash"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invoices_chain_id_idx").on(t.chainInvoiceId),
    uniqueIndex("invoices_idempotency_idx").on(t.merchantId, t.idempotencyKey),
    index("invoices_merchant_created_idx").on(t.merchantId, t.createdAt),
    index("invoices_status_expires_idx").on(t.status, t.expiresAt),
  ],
);

export const refunds = pgTable(
  "refunds",
  {
    id: text("id").primaryKey(), // rf_...
    invoiceId: text("invoice_id").notNull().references(() => invoices.id),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    status: text("status").$type<"submitted" | "confirmed" | "failed">().notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index"), // set once the InvoiceRefunded event is indexed
    createdAt: createdAt(),
  },
  (t) => [index("refunds_invoice_idx").on(t.invoiceId), index("refunds_tx_idx").on(t.txHash)],
);

/**
 * Webhook URLs added through the API (`/v1/webhook_endpoints`), for example by the Shopify app or the WooCommerce
 * plugin. Each has its own signing secret. They receive every event, alongside the URL set in the dashboard.
 */
export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: text("id").primaryKey(), // we_...
    merchantId: text("merchant_id").notNull().references(() => merchants.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    secret: text("secret").notNull(), // whsec_...; returned once, when the endpoint is created
    createdAt: createdAt(),
  },
  (t) => [index("webhook_endpoints_merchant_idx").on(t.merchantId)],
);

/**
 * A merchant moving tUSD8 out of their payout wallet. The wallet signs an EIP-3009 transfer and the DualPay
 * relayer submits it, so the merchant needs no gas. DualPay never holds the funds.
 */
export const withdrawals = pgTable(
  "withdrawals",
  {
    id: text("id").primaryKey(), // wd_...
    merchantId: text("merchant_id").notNull().references(() => merchants.id, { onDelete: "cascade" }),
    fromAddress: text("from_address").notNull(),
    toAddress: text("to_address").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(), // tUSD8 base units
    nonce: text("nonce").notNull(), // EIP-3009 nonce (bytes32)
    txHash: text("tx_hash").notNull(),
    status: text("status").$type<"submitted" | "confirmed" | "failed">().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("withdrawals_merchant_idx").on(t.merchantId, t.createdAt), uniqueIndex("withdrawals_nonce_idx").on(t.fromAddress, t.nonce)],
);

/** `ping` is the test event sent from the dashboard; it carries no invoice. */
export type WebhookEventType = "invoice.paid" | "invoice.expired" | "invoice.refunded" | "ping";

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(), // evt_...
    merchantId: text("merchant_id").notNull().references(() => merchants.id, { onDelete: "cascade" }),
    /** The event this delivers. One event goes to every endpoint, so several deliveries share it. Older rows: null, use `id`. */
    eventId: text("event_id"),
    /** The API-added endpoint this goes to, or null for the URL set in the dashboard. */
    endpointId: text("endpoint_id"),
    invoiceId: text("invoice_id").notNull(),
    type: text("type").$type<WebhookEventType>().notNull(),
    url: text("url").notNull(),
    payload: text("payload").notNull(), // exact JSON body that gets signed and sent
    status: text("status").$type<"pending" | "delivered" | "failed">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastStatusCode: integer("last_status_code"),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("webhook_due_idx").on(t.status, t.nextAttemptAt),
    index("webhook_merchant_idx").on(t.merchantId, t.createdAt),
  ],
);

/** Small key/value store for the indexer cursor. */
export const indexerState = pgTable("indexer_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
