export type InvoiceStatus = "pending" | "paid" | "expired" | "partially_refunded" | "refunded";

export interface Invoice {
  id: string;
  object: "invoice";
  status: InvoiceStatus;
  /** Decimal tUSD8 amount, e.g. "12.50". */
  amount: string;
  amount_base_units: string;
  currency: "tUSD8";
  description: string | null;
  metadata: Record<string, string>;
  merchant: { name: string; address: string };
  return_url: string | null;
  created_at: string;
  expires_at: string;
  /** Hosted page for a person to pay in the browser. */
  checkout_url: string;
  /** URL an agent GETs to pay over HTTP 402. */
  pay_url: string;
  payment: { payer: string | null; tx_hash: string; paid_at: string | null; explorer_url: string } | null;
  refunded_amount: string;
  chain: {
    chain_id: number;
    router: `0x${string}`;
    token: `0x${string}`;
    invoice: { id: `0x${string}`; merchant: `0x${string}`; amount: string; expiry: number };
    voucher: `0x${string}`;
  };
}

export interface Refund {
  id: string;
  object: "refund";
  invoice: string;
  amount: string;
  status: "submitted" | "confirmed" | "failed";
  tx_hash: string;
  explorer_url: string;
  created_at: string;
}

export interface CreateInvoiceParams {
  /** Decimal tUSD8 amount with at most 6 decimals, e.g. "12.50". */
  amount: string;
  description?: string;
  metadata?: Record<string, string>;
  return_url?: string;
  /** Seconds until the invoice expires. Default 1800. */
  expires_in?: number;
}

export interface Receipt {
  object: "receipt";
  invoice_id: string;
  status: InvoiceStatus;
  amount: string;
  currency: "tUSD8";
  merchant: { name: string; address: string };
  payer: string | null;
  tx_hash: string | null;
  explorer_url: string | null;
  paid_at: string | null;
  network: string;
}

interface WebhookEventBase {
  id: string;
  created: number;
}

/** An event about an invoice. `invoice.refunded` also carries the refund that triggered it. */
export interface InvoiceWebhookEvent extends WebhookEventBase {
  type: "invoice.paid" | "invoice.expired" | "invoice.refunded";
  data: { invoice: Invoice & { refund?: { amount: string; tx_hash: string; explorer_url: string } } };
}

/** The dashboard's "Send test event" button. Carries no invoice. */
export interface PingWebhookEvent extends WebhookEventBase {
  type: "ping";
  data: { message: string };
}

export type WebhookEvent = InvoiceWebhookEvent | PingWebhookEvent;

/** One entry of `accepts` in an x402 PaymentRequired object. */
export interface PaymentRequirement {
  scheme: string;
  network: string;
  amount: string;
  asset: `0x${string}`;
  payTo: `0x${string}`;
  maxTimeoutSeconds: number;
  extra: {
    invoiceId: string;
    expiresAt: number;
    router: `0x${string}`;
    invoiceDigest: `0x${string}`;
    invoice: { id: `0x${string}`; merchant: `0x${string}`; amount: string; expiry: number };
    voucher: `0x${string}`;
    name?: string;
    version?: string;
    nonce?: `0x${string}`;
    [key: string]: unknown;
  };
}

export interface PaymentRequired {
  x402Version: number;
  error?: string;
  resource: { url: string; description?: string; mimeType?: string };
  accepts: PaymentRequirement[];
}
