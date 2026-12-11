/** A small client for the DualPay API (docs/API.md in the repository). Mirrors the WooCommerce plugin's DualPay_API. */

/** There is no public hosted DualPay yet, so the default is a local server. Set DUALPAY_API_BASE to change it. */
export const DEFAULT_DUALPAY_API_BASE = "http://localhost:3000";

export function dualpayApiBase(env: Record<string, string | undefined> = process.env): string {
  return (env.DUALPAY_API_BASE || DEFAULT_DUALPAY_API_BASE).replace(/\/+$/, "");
}

/** An error answer from DualPay, or a network failure (status 0, code "network_error"). */
export class DualPayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** DualPay's stable error code, such as "invalid_api_key" or "refund_not_authorized". */
    readonly code: string = "",
  ) {
    super(message);
    this.name = "DualPayApiError";
  }
}

export type InvoiceStatus = "pending" | "paid" | "expired" | "partially_refunded" | "refunded";

export interface DualPayInvoice {
  id: string;
  object: "invoice";
  status: InvoiceStatus;
  amount: string;
  currency?: string;
  description?: string | null;
  metadata?: Record<string, string> | null;
  return_url?: string | null;
  expires_at: string;
  checkout_url: string;
  pay_url?: string;
  payment?: DualPayPayment | null;
  refunded_amount?: string;
  /** Only on invoice.refunded events: the refund that was just confirmed. */
  refund?: { amount: string; tx_hash?: string | null; explorer_url?: string | null } | null;
}

export interface DualPayPayment {
  payer?: string;
  tx_hash?: string;
  paid_at?: string;
  explorer_url?: string;
}

/** POST /v1/invoices/:id/refund answers 202 with this. The refund is confirmed later by invoice.refunded. */
export interface DualPayRefund {
  id: string;
  object: "refund";
  invoice: string;
  amount: string;
  status: "submitted";
  tx_hash?: string | null;
  explorer_url?: string | null;
  created_at?: string;
}

export interface DualPayWebhookEndpoint {
  id: string;
  object?: "webhook_endpoint";
  url: string;
  secret?: string;
  created_at?: string;
}

export interface CreateInvoiceBody {
  amount: string;
  description?: string;
  metadata?: Record<string, string>;
  return_url?: string;
  expires_in?: number;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface DualPayClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: FetchLike;
  /** Waits between retries. Tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

export class DualPayClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(opts: DualPayClientOptions) {
    this.apiKey = opts.apiKey.trim();
    this.baseUrl = (opts.baseUrl ?? dualpayApiBase()).replace(/\/+$/, "");
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = opts.timeoutMs ?? 20_000;
  }

  /**
   * Sends a request and returns the decoded JSON. A network error or a 5xx is retried once after a second, but only
   * for GET and for requests with an Idempotency-Key (sent again with the same key, so it still runs only once).
   * Anything else, refunds included, is never retried.
   */
  async request<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
      "User-Agent": "DualPay-Shopify/0.1",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    const attempts = !idempotencyKey && method !== "GET" ? 1 : 2;
    for (let i = 1; ; i++) {
      try {
        return await this.send<T>(method, path, headers, body);
      } catch (e) {
        const status = e instanceof DualPayApiError ? e.status : 0;
        const retryable = status === 0 || status >= 500;
        if (!retryable || i >= attempts) throw e;
        await this.sleep(1000);
      }
    }
  }

  private async send<T>(method: string, path: string, headers: Record<string, string>, body: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
        // Never let a framework cache API answers.
        cache: "no-store",
      });
    } catch (e) {
      throw new DualPayApiError(
        `Could not reach DualPay: ${e instanceof Error ? e.message : String(e)}`,
        0,
        "network_error",
      );
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const { code, message } = readError(json);
      throw new DualPayApiError(message || `DualPay answered HTTP ${res.status}`, res.status, code);
    }
    return (json ?? {}) as T;
  }

  createInvoice(body: CreateInvoiceBody, idempotencyKey: string): Promise<DualPayInvoice> {
    return this.request<DualPayInvoice>("POST", "/v1/invoices", body, idempotencyKey);
  }

  getInvoice(id: string): Promise<DualPayInvoice> {
    return this.request<DualPayInvoice>("GET", `/v1/invoices/${encodeURIComponent(id)}`);
  }

  /** Checks the key with the cheapest authenticated call. Throws DualPayApiError (401 for a bad key). */
  async checkKey(): Promise<void> {
    await this.request("GET", "/v1/invoices?limit=1");
  }

  async listWebhookEndpoints(): Promise<DualPayWebhookEndpoint[]> {
    const res = await this.request<{ data?: DualPayWebhookEndpoint[] }>("GET", "/v1/webhook_endpoints");
    return Array.isArray(res.data) ? res.data : [];
  }

  createWebhookEndpoint(url: string): Promise<DualPayWebhookEndpoint> {
    return this.request<DualPayWebhookEndpoint>("POST", "/v1/webhook_endpoints", { url });
  }

  async deleteWebhookEndpoint(id: string): Promise<void> {
    await this.request("DELETE", `/v1/webhook_endpoints/${encodeURIComponent(id)}`);
  }

  /**
   * Refunds a paid invoice to the address that paid it. Leave amount out to refund what is left. DualPay does not
   * support an Idempotency-Key here, so this is sent once and never retried; a lost answer must be checked by hand.
   */
  refundInvoice(invoiceId: string, amount?: string): Promise<DualPayRefund> {
    return this.request<DualPayRefund>(
      "POST",
      `/v1/invoices/${encodeURIComponent(invoiceId)}/refund`,
      amount === undefined ? {} : { amount },
    );
  }
}

/** Reads DualPay's {"error": {"code", "message"}} body. Anything else gives empty strings. */
function readError(json: unknown): { code: string; message: string } {
  if (!json || typeof json !== "object") return { code: "", message: "" };
  const error = (json as { error?: unknown }).error;
  if (typeof error === "string") return { code: "", message: error };
  if (!error || typeof error !== "object") return { code: "", message: "" };
  const { code, message } = error as { code?: unknown; message?: unknown };
  return {
    code: typeof code === "string" ? code : "",
    message: typeof message === "string" ? message : "",
  };
}
