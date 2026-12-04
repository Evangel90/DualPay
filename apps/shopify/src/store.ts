import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.js";

export interface ShopRecord {
  shop: string;
  accessToken: string;
  /** Unix ms. Absent for non-expiring tokens. */
  accessTokenExpiresAt?: number;
  refreshToken?: string;
}

export interface OrderLink {
  shop: string;
  /** Numeric Shopify order id. */
  orderId: string;
  orderGid: string;
  orderName: string;
  email: string | null;
  invoiceId: string;
  checkoutUrl: string;
  paid: boolean;
}

interface Data {
  shops: Record<string, ShopRecord>;
  /** Keyed by `${shop}:${orderId}`. */
  orders: Record<string, OrderLink>;
}

/**
 * A JSON file is enough for a hackathon app serving a few development stores. It holds
 * shop access tokens, so the file is git-ignored; a real deployment would use a database
 * with the tokens encrypted at rest.
 */
function load(): Data {
  try {
    return JSON.parse(readFileSync(config.dataFile, "utf8")) as Data;
  } catch {
    return { shops: {}, orders: {} };
  }
}

function save(data: Data): void {
  mkdirSync(dirname(config.dataFile), { recursive: true });
  const tmp = `${config.dataFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, config.dataFile);
}

export const store = {
  getShop: (shop: string) => load().shops[shop],
  saveShop(record: ShopRecord) {
    const data = load();
    data.shops[record.shop] = record;
    save(data);
  },
  getOrder: (shop: string, orderId: string) => load().orders[`${shop}:${orderId}`],
  findOrderByName(shop: string, orderName: string, email: string) {
    const wanted = orderName.replace(/^#/, "").trim();
    return Object.values(load().orders).find(
      (o) =>
        o.shop === shop &&
        o.orderName.replace(/^#/, "") === wanted &&
        o.email?.toLowerCase() === email.trim().toLowerCase(),
    );
  },
  saveOrder(link: OrderLink) {
    const data = load();
    data.orders[`${link.shop}:${link.orderId}`] = link;
    save(data);
  },
};
