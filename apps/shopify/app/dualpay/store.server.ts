import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type {
  DualPayOrderRecord,
  DualPayRefundRecord,
  DualPayStore,
  NewOrderRecord,
  NewRefundRecord,
  OrderPaymentStatus,
  RefundRequestStatus,
  ShopSettings,
} from "./store";

/** DualPayStore on the app's Prisma database (SQLite in development; any Prisma provider works). */
export class PrismaDualPayStore implements DualPayStore {
  constructor(private readonly db: PrismaClient) {}

  private static shop(row: {
    shop: string;
    apiKey: string;
    gatewayName: string;
    linkLifetimeHours: number;
    webhookEndpointId: string | null;
    webhookUrl: string | null;
    webhookSecret: string | null;
    webhookKeyHash: string | null;
    appUrlPublished: string | null;
  }): ShopSettings {
    return {
      shop: row.shop,
      apiKey: row.apiKey,
      gatewayName: row.gatewayName,
      linkLifetimeHours: row.linkLifetimeHours,
      webhookEndpointId: row.webhookEndpointId,
      webhookUrl: row.webhookUrl,
      webhookSecret: row.webhookSecret,
      webhookKeyHash: row.webhookKeyHash,
      appUrlPublished: row.appUrlPublished,
    };
  }

  private static order(row: {
    shop: string;
    orderId: string;
    orderGid: string;
    orderName: string;
    invoiceId: string;
    checkoutUrl: string;
    amount: string;
    expiresAt: Date;
    status: string;
    txHash: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): DualPayOrderRecord {
    return { ...row, status: row.status as OrderPaymentStatus };
  }

  async getShop(shop: string) {
    const row = await this.db.dualPayShop.findUnique({ where: { shop } });
    return row ? PrismaDualPayStore.shop(row) : null;
  }

  async saveShop(shop: string, data: Partial<Omit<ShopSettings, "shop">>) {
    const row = await this.db.dualPayShop.upsert({
      where: { shop },
      create: { shop, ...data },
      update: data,
    });
    return PrismaDualPayStore.shop(row);
  }

  async deleteShop(shop: string) {
    await this.db.dualPayShop.deleteMany({ where: { shop } });
  }

  async listConnectedShops() {
    const rows = await this.db.dualPayShop.findMany({ where: { NOT: { apiKey: "" } } });
    return rows.map(PrismaDualPayStore.shop);
  }

  async getOrder(shop: string, orderId: string) {
    const row = await this.db.dualPayOrder.findUnique({ where: { shop_orderId: { shop, orderId } } });
    return row ? PrismaDualPayStore.order(row) : null;
  }

  async getOrderByInvoice(shop: string, invoiceId: string) {
    const row = await this.db.dualPayOrder.findUnique({ where: { shop_invoiceId: { shop, invoiceId } } });
    return row ? PrismaDualPayStore.order(row) : null;
  }

  async upsertOrder(record: NewOrderRecord) {
    const data = { ...record, status: record.status ?? "pending" };
    const row = await this.db.dualPayOrder.upsert({
      where: { shop_orderId: { shop: record.shop, orderId: record.orderId } },
      create: data,
      update: data,
    });
    return PrismaDualPayStore.order(row);
  }

  async updateOrder(shop: string, orderId: string, data: Partial<Pick<DualPayOrderRecord, "status" | "txHash">>) {
    await this.db.dualPayOrder.updateMany({ where: { shop, orderId }, data });
  }

  async listRecentOrders(shop: string, limit: number) {
    const rows = await this.db.dualPayOrder.findMany({ where: { shop }, orderBy: { createdAt: "desc" }, take: limit });
    return rows.map(PrismaDualPayStore.order);
  }

  async hasSeenEvent(shop: string, eventId: string) {
    return (await this.db.dualPayEvent.count({ where: { shop, eventId } })) > 0;
  }

  async markEventSeen(shop: string, eventId: string) {
    await this.db.dualPayEvent.upsert({
      where: { shop_eventId: { shop, eventId } },
      create: { shop, eventId },
      update: {},
    });
  }

  async claimRefund(record: NewRefundRecord) {
    try {
      await this.db.dualPayRefund.create({ data: { ...record, status: "submitting" } });
      return true;
    } catch (e) {
      // P2002: the (shop, shopifyRefundId) primary key exists, so this refund was claimed before.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  }

  async updateRefund(
    shop: string,
    shopifyRefundId: string,
    data: Partial<Pick<DualPayRefundRecord, "status" | "refundId" | "txHash">>,
  ) {
    await this.db.dualPayRefund.updateMany({ where: { shop, shopifyRefundId }, data });
  }

  async getRefund(shop: string, shopifyRefundId: string) {
    const row = await this.db.dualPayRefund.findUnique({ where: { shop_shopifyRefundId: { shop, shopifyRefundId } } });
    return row ? { ...row, status: row.status as RefundRequestStatus } : null;
  }
}
