/* eslint-disable @typescript-eslint/no-explicit-any -- GraphQL variables in a test fake */
import { DualPayClient } from "../app/dualpay/client";
import { ShopifyAdmin, type AdminGraphql } from "../app/dualpay/shopify-admin";

/**
 * A fake DualPay API behind `fetch`, implementing just enough of docs/API.md: invoices with Idempotency-Key replay,
 * webhook endpoints, refunds, key checks, and the {"error": {"code", "message"}} error shape.
 */
export class FakeDualPay {
  validKeys = new Set(["dp_test_good"]);
  requests: { method: string; path: string; headers: Record<string, string>; body: unknown }[] = [];
  invoices = new Map<string, Record<string, unknown>>();
  idempotency = new Map<string, { status: number; body: unknown }>();
  endpoints: { id: string; url: string; secret: string }[] = [];
  refunds: Record<string, unknown>[] = [];
  /** Statuses to answer the next requests with, before handling normally (e.g. [500] for one failure). */
  failNext: number[] = [];
  /** An error to answer refund requests with, e.g. { status: 409, code: "refund_not_authorized" }. */
  refundError: { status: number; code: string; message?: string } | null = null;
  private seq = 0;

  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const headers = Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]),
    );
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    this.requests.push({ method, path: url.pathname + url.search, headers, body });

    const fail = this.failNext.shift();
    if (fail) return json(fail, error("internal_error", `fake failure ${fail}`));

    const key = headers.authorization?.replace(/^Bearer /, "") ?? "";
    if (!this.validKeys.has(key)) return json(401, error("invalid_api_key", "The API key is wrong, revoked or expired."));

    const idem = headers["idempotency-key"];
    if (idem && this.idempotency.has(`${key}:${idem}`)) {
      const saved = this.idempotency.get(`${key}:${idem}`)!;
      return json(saved.status === 201 ? 200 : saved.status, saved.body, { "Idempotent-Replayed": "true" });
    }
    const res = this.route(method, url, body);
    if (idem && res.status < 500) this.idempotency.set(`${key}:${idem}`, res);
    return json(res.status, res.body);
  };

  private route(method: string, url: URL, body: Record<string, unknown> | undefined): { status: number; body: unknown } {
    const id = () => (++this.seq).toString(16).padStart(24, "0");
    if (method === "GET" && url.pathname === "/v1/invoices") {
      return { status: 200, body: { object: "list", data: [], has_more: false } };
    }
    if (method === "POST" && url.pathname === "/v1/invoices") {
      const expiresIn = Number(body!.expires_in ?? 1800);
      if (expiresIn < 60 || expiresIn > 604800) {
        return { status: 400, body: error("invalid_request", "expires_in must be between 60 and 604800") };
      }
      const inv = {
        id: `inv_${id()}`,
        object: "invoice",
        status: "pending",
        amount: String(body!.amount),
        currency: "tUSD8",
        description: body!.description ?? null,
        metadata: body!.metadata ?? {},
        return_url: body!.return_url ?? null,
        payment: null,
        refunded_amount: "0",
        checkout_url: `http://localhost:3000/pay/inv_${this.seq}`,
        pay_url: `http://localhost:3000/v1/invoices/inv_${this.seq}/pay`,
        expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      };
      this.invoices.set(inv.id, inv);
      return { status: 201, body: inv };
    }
    if (method === "GET" && url.pathname === "/v1/webhook_endpoints") {
      return {
        status: 200,
        body: { object: "list", data: this.endpoints.map(({ id, url }) => ({ id, object: "webhook_endpoint", url })), has_more: false },
      };
    }
    if (method === "POST" && url.pathname === "/v1/webhook_endpoints") {
      const target = String(body!.url);
      if (!/^https?:\/\//.test(target)) return { status: 400, body: error("invalid_request", "url must be an http or https URL") };
      if (this.endpoints.length >= 10) {
        return { status: 409, body: error("too_many_webhook_endpoints", "The account already has 10 endpoints added through the API.") };
      }
      const ep = { id: `we_${id()}`, url: target, secret: `whsec_${id()}` };
      this.endpoints.push(ep);
      return { status: 201, body: { ...ep, object: "webhook_endpoint", created_at: new Date().toISOString() } };
    }
    const del = /^\/v1\/webhook_endpoints\/(.+)$/.exec(url.pathname);
    if (method === "DELETE" && del) {
      const before = this.endpoints.length;
      this.endpoints = this.endpoints.filter((e) => e.id !== del[1]);
      return before === this.endpoints.length
        ? { status: 404, body: error("not_found", "No webhook endpoint with that ID.") }
        : { status: 200, body: { id: del[1], object: "webhook_endpoint", deleted: true } };
    }
    const refund = /^\/v1\/invoices\/([^/]+)\/refund$/.exec(url.pathname);
    if (method === "POST" && refund) {
      if (this.refundError) {
        const { status, code, message } = this.refundError;
        return { status, body: error(code, message ?? `fake ${code}`) };
      }
      const re = {
        id: `rf_${id()}`,
        object: "refund",
        invoice: refund[1],
        amount: body?.amount ?? "all",
        status: "submitted",
        tx_hash: `0x${"ab".repeat(32)}`,
        explorer_url: `https://explorer-test.qday.info/tx/0x${"ab".repeat(32)}`,
        created_at: new Date().toISOString(),
      };
      this.refunds.push(re);
      return { status: 202, body: re };
    }
    return { status: 404, body: error("not_found", "no route") };
  }

  client = (apiKey: string) =>
    new DualPayClient({ apiKey, baseUrl: "http://dualpay.test", fetch: this.fetch, sleep: async () => {} });
}

function error(code: string, message: string) {
  return { error: { code, message } };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

export interface FakeOrder {
  id: string;
  name: string;
  displayFinancialStatus: string;
  cancelledAt: string | null;
  note: string | null;
  outstanding: string;
  currency: string;
  tags: Set<string>;
  metafields: Record<string, string>;
}

/** A fake Shopify Admin GraphQL API for the operations ShopifyAdmin sends. */
export class FakeShopify {
  orders = new Map<string, FakeOrder>();
  shopMetafields: Record<string, string> = {};
  calls: { operation: string; variables: Record<string, unknown> }[] = [];
  currencyCode = "USD";

  addOrder(id: number, outstanding = "25.00", extra: Partial<FakeOrder> = {}): FakeOrder {
    const order: FakeOrder = {
      id: `gid://shopify/Order/${id}`,
      name: `#${1000 + id}`,
      displayFinancialStatus: "PENDING",
      cancelledAt: null,
      note: null,
      outstanding,
      currency: "USD",
      tags: new Set(),
      metafields: {},
      ...extra,
    };
    this.orders.set(order.id, order);
    return order;
  }

  graphql: AdminGraphql = async (query, options) => {
    const operation = /(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? "unknown";
    const v = (options?.variables ?? {}) as Record<string, any>;
    this.calls.push({ operation, variables: v });
    const data = this.handle(operation, v);
    return { json: async () => ({ data }) };
  };

  private handle(op: string, v: Record<string, any>): unknown {
    const ok = { userErrors: [] };
    switch (op) {
      case "DualPayOrder": {
        const o = this.orders.get(v.id);
        return {
          order: o && {
            id: o.id,
            name: o.name,
            displayFinancialStatus: o.displayFinancialStatus,
            cancelledAt: o.cancelledAt,
            note: o.note,
            totalOutstandingSet: { shopMoney: { amount: o.outstanding, currencyCode: o.currency } },
          },
        };
      }
      case "DualPayMarkAsPaid": {
        const o = this.orders.get(v.input.id)!;
        o.displayFinancialStatus = "PAID";
        o.outstanding = "0.0";
        return { orderMarkAsPaid: { order: { id: o.id, displayFinancialStatus: "PAID" }, userErrors: [] } };
      }
      case "DualPayTagsAdd":
        for (const t of v.tags) this.orders.get(v.id)?.tags.add(t);
        return { tagsAdd: ok };
      case "DualPayTagsRemove":
        for (const t of v.tags) this.orders.get(v.id)?.tags.delete(t);
        return { tagsRemove: ok };
      case "DualPayOrderNote":
        return { order: { note: this.orders.get(v.id)?.note ?? null } };
      case "DualPayOrderNoteUpdate": {
        const o = this.orders.get(v.input.id);
        if (o) o.note = v.input.note;
        return { orderUpdate: ok };
      }
      case "DualPayMetafieldsSet":
        for (const m of v.metafields) {
          const target = m.ownerId.startsWith("gid://shopify/Shop/") ? this.shopMetafields : this.orders.get(m.ownerId)?.metafields;
          if (target) target[`${m.namespace}.${m.key}`] = m.value;
        }
        return { metafieldsSet: ok };
      case "DualPayShop":
        return { shop: { id: "gid://shopify/Shop/1", currencyCode: this.currencyCode } };
      default:
        throw new Error(`FakeShopify: unexpected operation ${op}`);
    }
  }

  admin = () => new ShopifyAdmin(this.graphql);

  count(operation: string): number {
    return this.calls.filter((c) => c.operation === operation).length;
  }
}
