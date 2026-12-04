import { config } from "./config.js";
import { store, type ShopRecord } from "./store.js";

interface TokenResponse {
  access_token: string;
  scope: string;
  expires_in?: number;
  refresh_token?: string;
}

async function tokenRequest(shop: string, fields: Record<string, string>): Promise<ShopRecord> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...fields }),
  });
  if (!res.ok) throw new Error(`Shopify token request failed: HTTP ${res.status} ${await res.text()}`);
  const token = (await res.json()) as TokenResponse;
  const record: ShopRecord = {
    shop,
    accessToken: token.access_token,
    accessTokenExpiresAt: token.expires_in ? Date.now() + token.expires_in * 1000 : undefined,
    refreshToken: token.refresh_token,
  };
  store.saveShop(record);
  return record;
}

/** Exchanges the OAuth code for an expiring offline token and stores it. */
export const exchangeCode = (shop: string, code: string) => tokenRequest(shop, { code, expiring: "1" });

/** Returns a valid access token, refreshing it (and storing the rotated pair) when near expiry. */
async function accessToken(shop: string): Promise<string> {
  const record = store.getShop(shop);
  if (!record) throw new Error(`Shop ${shop} has not installed the app`);
  const fresh = !record.accessTokenExpiresAt || record.accessTokenExpiresAt > Date.now() + 60_000;
  if (fresh || !record.refreshToken) return record.accessToken;
  const refreshed = await tokenRequest(shop, { grant_type: "refresh_token", refresh_token: record.refreshToken });
  return refreshed.accessToken;
}

/** Runs an Admin GraphQL operation and throws on transport, GraphQL or user errors. */
export async function adminGraphql<T>(shop: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${shop}/admin/api/${config.apiVersion}/graphql.json`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Shopify-Access-Token": await accessToken(shop) },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify GraphQL HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { data?: Record<string, { userErrors?: { message: string }[] }>; errors?: unknown };
  if (body.errors) throw new Error(`Shopify GraphQL errors: ${JSON.stringify(body.errors)}`);
  for (const result of Object.values(body.data ?? {})) {
    if (result?.userErrors?.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
  }
  return body.data as T;
}

export async function subscribeToOrders(shop: string): Promise<void> {
  await adminGraphql(
    shop,
    `mutation ($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
       webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
         webhookSubscription { id }
         userErrors { field message }
       }
     }`,
    { topic: "ORDERS_CREATE", webhookSubscription: { uri: `${config.appUrl}/webhooks/shopify` } },
  ).catch((err: Error) => {
    // Re-installing hits "address has already been taken"; the existing subscription is fine.
    if (!/already been taken/i.test(err.message)) throw err;
  });
}

export const markOrderPaid = (shop: string, orderGid: string) =>
  adminGraphql(
    shop,
    `mutation ($input: OrderMarkAsPaidInput!) {
       orderMarkAsPaid(input: $input) { order { id } userErrors { field message } }
     }`,
    { input: { id: orderGid } },
  );

/** Appends a line to the order's note (orderUpdate replaces the note, so read it first). */
export async function appendOrderNote(shop: string, orderGid: string, line: string): Promise<void> {
  const current = await adminGraphql<{ order: { note: string | null } | null }>(
    shop,
    `query ($id: ID!) { order(id: $id) { note } }`,
    { id: orderGid },
  );
  const note = [current.order?.note, line].filter(Boolean).join("\n").slice(0, 5000);
  await adminGraphql(
    shop,
    `mutation ($input: OrderInput!) { orderUpdate(input: $input) { order { id } userErrors { field message } } }`,
    { input: { id: orderGid, note } },
  );
}

export const tagOrder = (shop: string, orderGid: string, tags: string[]) =>
  adminGraphql(shop, `mutation ($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { field message } } }`, {
    id: orderGid,
    tags,
  });

/** Emails the customer Shopify's invoice notification with the DualPay link in the message. */
export const emailPayLink = (shop: string, orderGid: string, checkoutUrl: string) =>
  adminGraphql(
    shop,
    `mutation ($id: ID!, $email: EmailInput) {
       orderInvoiceSend(id: $id, email: $email) { order { id } userErrors { field message } }
     }`,
    {
      id: orderGid,
      email: {
        subject: "Complete your payment in tUSD8",
        customMessage: `Pay for your order with tUSD8 on QDay Aevum here: ${checkoutUrl}`,
      },
    },
  );
