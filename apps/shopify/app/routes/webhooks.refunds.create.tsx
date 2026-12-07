import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { handleRefundCreated, type ShopifyRefundPayload } from "../dualpay/refunds";
import { clientFor, dualpayStore } from "../dualpay/services.server";
import { ShopifyAdmin } from "../dualpay/shopify-admin";

/**
 * refunds/create: a refund recorded in Shopify on a DualPay-paid order is sent to DualPay, once. Errors are written to
 * the order note rather than thrown, so Shopify does not resend a refund that may have gone out.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, payload, admin } = await authenticate.webhook(request);
  if (!admin) return new Response();

  const result = await handleRefundCreated({
    shop,
    refund: payload as ShopifyRefundPayload,
    store: dualpayStore,
    clientFor,
    admin: new ShopifyAdmin(admin.graphql),
  });
  if (result !== "not dualpay") console.log(`DualPay: refunds/create ${payload.id} on ${shop}: ${result}`);
  return Response.json({ result });
};
