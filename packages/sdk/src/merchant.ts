import { toError } from "./errors.js";
import type { CreateInvoiceParams, Invoice, InvoiceStatus, Refund } from "./types.js";

export interface DualPayOptions {
  /** Merchant API key (dp_test_...). */
  apiKey: string;
  /** Base URL of the DualPay server, e.g. http://localhost:3000 */
  baseUrl: string;
  fetch?: typeof fetch;
}

/** Client for the merchant REST API. */
export class DualPay {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly options: DualPayOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  private async request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const res = await this.fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw await toError(res);
    return (await res.json()) as T;
  }

  /** Create an invoice. Pass `idempotencyKey` so a retried request cannot create a duplicate. */
  createInvoice(params: CreateInvoiceParams, options: { idempotencyKey?: string } = {}): Promise<Invoice> {
    return this.request(
      "POST",
      "/v1/invoices",
      params,
      options.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {},
    );
  }

  getInvoice(id: string): Promise<Invoice> {
    return this.request("GET", `/v1/invoices/${encodeURIComponent(id)}`);
  }

  listInvoices(
    params: { limit?: number; starting_after?: string; status?: InvoiceStatus } = {},
  ): Promise<{ object: "list"; data: Invoice[]; has_more: boolean }> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, String(value));
    const suffix = query.size ? `?${query}` : "";
    return this.request("GET", `/v1/invoices${suffix}`);
  }

  /**
   * Refund a paid invoice (all of it, or `amount`). Submitted on-chain by the DualPay relayer;
   * requires the merchant to have enabled API refunds for the payout address.
   */
  refundInvoice(id: string, params: { amount?: string } = {}): Promise<Refund> {
    return this.request("POST", `/v1/invoices/${encodeURIComponent(id)}/refund`, params);
  }
}
