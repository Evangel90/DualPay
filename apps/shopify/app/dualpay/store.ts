/**
 * What the app remembers about each shop and each DualPay order. The Prisma implementation is in store.server.ts;
 * tests use the in-memory one below.
 */

export interface ShopSettings {
  shop: string;
  apiKey: string;
  gatewayName: string;
  linkLifetimeHours: number;
  /** The DualPay webhook endpoint this app registered for the shop, and its signing secret. */
  webhookEndpointId: string | null;
  webhookUrl: string | null;
  webhookSecret: string | null;
  /** SHA-256 of the API key the endpoint was registered with, so a new key re-registers. */
  webhookKeyHash: string | null;
  /** The app URL last written to the shop metafield the checkout extension reads. */
  appUrlPublished: string | null;
}

export type OrderPaymentStatus = "pending" | "paid" | "expired" | "mismatch";

export interface DualPayOrderRecord {
  shop: string;
  /** Shopify's numeric order id, as a string. */
  orderId: string;
  orderGid: string;
  orderName: string;
  invoiceId: string;
  checkoutUrl: string;
  amount: string;
  expiresAt: Date;
  status: OrderPaymentStatus;
  txHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewOrderRecord = Omit<DualPayOrderRecord, "createdAt" | "updatedAt" | "txHash" | "status"> & {
  status?: OrderPaymentStatus;
};

/**
 * submitting: claimed, request not answered yet (if it stays so, the answer was lost: check the invoice by hand).
 * submitted: DualPay accepted it (202). refused: DualPay answered with an error, so nothing was sent.
 */
export type RefundRequestStatus = "submitting" | "submitted" | "refused";

export interface DualPayRefundRecord {
  shop: string;
  /** Shopify's numeric refund id, as a string. */
  shopifyRefundId: string;
  orderId: string;
  invoiceId: string;
  amount: string;
  status: RefundRequestStatus;
  /** DualPay's refund id (rf_...), once accepted. */
  refundId: string | null;
  txHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewRefundRecord = Pick<DualPayRefundRecord, "shop" | "shopifyRefundId" | "orderId" | "invoiceId" | "amount">;

export interface DualPayStore {
  getShop(shop: string): Promise<ShopSettings | null>;
  /** Creates or updates; fields left out keep their value. */
  saveShop(shop: string, data: Partial<Omit<ShopSettings, "shop">>): Promise<ShopSettings>;
  deleteShop(shop: string): Promise<void>;
  /** Shops with an API key, for re-registering webhooks when the app URL changes. */
  listConnectedShops(): Promise<ShopSettings[]>;

  getOrder(shop: string, orderId: string): Promise<DualPayOrderRecord | null>;
  getOrderByInvoice(shop: string, invoiceId: string): Promise<DualPayOrderRecord | null>;
  /** Inserts, or replaces the invoice of an existing (shop, orderId) record. */
  upsertOrder(record: NewOrderRecord): Promise<DualPayOrderRecord>;
  updateOrder(
    shop: string,
    orderId: string,
    data: Partial<Pick<DualPayOrderRecord, "status" | "txHash">>,
  ): Promise<void>;
  listRecentOrders(shop: string, limit: number): Promise<DualPayOrderRecord[]>;

  hasSeenEvent(shop: string, eventId: string): Promise<boolean>;
  markEventSeen(shop: string, eventId: string): Promise<void>;

  /**
   * Claims a Shopify refund before it is sent to DualPay. Returns false if it was claimed before. DualPay refunds take
   * no Idempotency-Key, so this claim is what makes each Shopify refund reach DualPay at most once.
   */
  claimRefund(record: NewRefundRecord): Promise<boolean>;
  updateRefund(
    shop: string,
    shopifyRefundId: string,
    data: Partial<Pick<DualPayRefundRecord, "status" | "refundId" | "txHash">>,
  ): Promise<void>;
  getRefund(shop: string, shopifyRefundId: string): Promise<DualPayRefundRecord | null>;
}

export function defaultShopSettings(shop: string): ShopSettings {
  return {
    shop,
    apiKey: "",
    gatewayName: "",
    linkLifetimeHours: 24,
    webhookEndpointId: null,
    webhookUrl: null,
    webhookSecret: null,
    webhookKeyHash: null,
    appUrlPublished: null,
  };
}

export class MemoryStore implements DualPayStore {
  shops = new Map<string, ShopSettings>();
  orders: DualPayOrderRecord[] = [];
  events = new Set<string>();
  refunds: DualPayRefundRecord[] = [];

  async getShop(shop: string) {
    const s = this.shops.get(shop);
    return s ? { ...s } : null;
  }

  async saveShop(shop: string, data: Partial<Omit<ShopSettings, "shop">>) {
    const next = { ...(this.shops.get(shop) ?? defaultShopSettings(shop)), ...data, shop };
    this.shops.set(shop, next);
    return { ...next };
  }

  async deleteShop(shop: string) {
    this.shops.delete(shop);
  }

  async listConnectedShops() {
    return [...this.shops.values()].filter((s) => s.apiKey !== "").map((s) => ({ ...s }));
  }

  async getOrder(shop: string, orderId: string) {
    const o = this.orders.find((r) => r.shop === shop && r.orderId === orderId);
    return o ? { ...o } : null;
  }

  async getOrderByInvoice(shop: string, invoiceId: string) {
    const o = this.orders.find((r) => r.shop === shop && r.invoiceId === invoiceId);
    return o ? { ...o } : null;
  }

  async upsertOrder(record: NewOrderRecord) {
    const now = new Date();
    const i = this.orders.findIndex((r) => r.shop === record.shop && r.orderId === record.orderId);
    const prev = i >= 0 ? this.orders[i] : null;
    const next: DualPayOrderRecord = {
      txHash: null,
      createdAt: prev?.createdAt ?? now,
      ...prev,
      ...record,
      status: record.status ?? "pending",
      updatedAt: now,
    };
    if (i >= 0) this.orders[i] = next;
    else this.orders.push(next);
    return { ...next };
  }

  async updateOrder(shop: string, orderId: string, data: Partial<Pick<DualPayOrderRecord, "status" | "txHash">>) {
    const o = this.orders.find((r) => r.shop === shop && r.orderId === orderId);
    if (o) Object.assign(o, data, { updatedAt: new Date() });
  }

  async listRecentOrders(shop: string, limit: number) {
    return this.orders
      .filter((r) => r.shop === shop)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }

  async hasSeenEvent(shop: string, eventId: string) {
    return this.events.has(`${shop}:${eventId}`);
  }

  async markEventSeen(shop: string, eventId: string) {
    this.events.add(`${shop}:${eventId}`);
  }

  async claimRefund(record: NewRefundRecord) {
    if (this.refunds.some((r) => r.shop === record.shop && r.shopifyRefundId === record.shopifyRefundId)) return false;
    const now = new Date();
    this.refunds.push({ ...record, status: "submitting", refundId: null, txHash: null, createdAt: now, updatedAt: now });
    return true;
  }

  async updateRefund(
    shop: string,
    shopifyRefundId: string,
    data: Partial<Pick<DualPayRefundRecord, "status" | "refundId" | "txHash">>,
  ) {
    const r = this.refunds.find((x) => x.shop === shop && x.shopifyRefundId === shopifyRefundId);
    if (r) Object.assign(r, data, { updatedAt: new Date() });
  }

  async getRefund(shop: string, shopifyRefundId: string) {
    const r = this.refunds.find((x) => x.shop === shop && x.shopifyRefundId === shopifyRefundId);
    return r ? { ...r } : null;
  }
}
