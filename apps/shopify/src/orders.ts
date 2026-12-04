import { DualPay, type Invoice } from "@dualpay/sdk";
import { config } from "./config.js";
import { appendOrderNote, emailPayLink, markOrderPaid, tagOrder } from "./shopify.js";
import { store } from "./store.js";

/** The fields of the orders/create webhook payload this app reads. */
export interface ShopifyOrder {
  id: number;
  admin_graphql_api_id?: string;
  name: string;
  email?: string | null;
  contact_email?: string | null;
  currency: string;
  total_price: string;
  total_outstanding?: string;
  financial_status?: string;
  payment_gateway_names?: string[];
  order_status_url?: string | { order_status_url?: string };
}

const dualpay = () => new DualPay({ apiKey: config.dualpayApiKey, baseUrl: config.dualpayBaseUrl });

export function usesDualPay(order: ShopifyOrder): boolean {
  const wanted = config.paymentMethodName.trim().toLowerCase();
  return (order.payment_gateway_names ?? []).some((name) => name.trim().toLowerCase() === wanted);
}

/** orders/create: create a DualPay invoice for the order and get the pay link to the customer. */
export async function handleOrderCreated(shop: string, order: ShopifyOrder): Promise<"ignored" | "created"> {
  if (!usesDualPay(order)) return "ignored";
  const orderId = String(order.id);
  const orderGid = order.admin_graphql_api_id ?? `gid://shopify/Order/${orderId}`;
  if (store.getOrder(shop, orderId)) return "ignored"; // duplicate webhook delivery

  if (order.currency !== "USD") {
    // tUSD8 is charged 1:1 with USD; other currencies are not converted.
    await appendOrderNote(shop, orderGid, `DualPay: no invoice created, order currency ${order.currency} is not USD.`);
    return "ignored";
  }

  const statusUrl =
    typeof order.order_status_url === "string" ? order.order_status_url : order.order_status_url?.order_status_url;
  const invoice = await dualpay().createInvoice(
    {
      amount: order.total_outstanding && Number(order.total_outstanding) > 0 ? order.total_outstanding : order.total_price,
      description: `Order ${order.name} at ${shop}`,
      metadata: { source: "shopify", shop, order_id: orderId, order_name: order.name },
      return_url: statusUrl,
      expires_in: 24 * 3600,
    },
    { idempotencyKey: `shopify-${shop}-${orderId}` },
  );

  store.saveOrder({
    shop,
    orderId,
    orderGid,
    orderName: order.name,
    email: order.email ?? order.contact_email ?? null,
    invoiceId: invoice.id,
    checkoutUrl: invoice.checkout_url,
    paid: false,
  });

  // Best effort: the pay link is also served to the thank-you / order status extension.
  await appendOrderNote(shop, orderGid, `DualPay invoice ${invoice.id}. Pay link: ${invoice.checkout_url}`).catch(logError);
  await tagOrder(shop, orderGid, ["dualpay-pending"]).catch(logError);
  if (order.email ?? order.contact_email) await emailPayLink(shop, orderGid, invoice.checkout_url).catch(logError);
  return "created";
}

/** DualPay invoice.paid: mark the Shopify order paid and record the transaction hash. */
export async function handleInvoicePaid(invoice: Invoice): Promise<"ignored" | "marked_paid"> {
  const { source, shop, order_id: orderId } = invoice.metadata;
  if (source !== "shopify" || !shop || !orderId) return "ignored";
  const link = store.getOrder(shop, orderId);
  if (!link || link.invoiceId !== invoice.id || link.paid) return "ignored";

  await markOrderPaid(shop, link.orderGid);
  store.saveOrder({ ...link, paid: true });
  const tx = invoice.payment?.tx_hash ?? "unknown";
  await appendOrderNote(
    shop,
    link.orderGid,
    `Paid ${invoice.amount} tUSD8 via DualPay. Tx: ${tx} ${invoice.payment?.explorer_url ?? ""}`.trim(),
  ).catch(logError);
  await tagOrder(shop, link.orderGid, ["dualpay-paid"]).catch(logError);
  return "marked_paid";
}

/** DualPay invoice.expired: flag the order for the merchant. The order itself is left open. */
export async function handleInvoiceExpired(invoice: Invoice): Promise<void> {
  const { source, shop, order_id: orderId } = invoice.metadata;
  if (source !== "shopify" || !shop || !orderId) return;
  const link = store.getOrder(shop, orderId);
  if (!link || link.invoiceId !== invoice.id) return;
  await appendOrderNote(shop, link.orderGid, `DualPay invoice ${invoice.id} expired unpaid.`).catch(logError);
  await tagOrder(shop, link.orderGid, ["dualpay-expired"]).catch(logError);
}

function logError(err: unknown) {
  console.error("[shopify]", err instanceof Error ? err.message : err);
}
