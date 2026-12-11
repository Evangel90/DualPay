import { createHash } from "node:crypto";
import { DualPayApiError, DualPayClient } from "./client";
import type { DualPayStore, ShopSettings } from "./store";
import type { ShopifyAdmin } from "./shopify-admin";

/**
 * Connecting a shop to DualPay: checking its API key, and registering the app's webhook URL with DualPay
 * (POST /v1/webhook_endpoints) so payment events reach it. Mirrors the WooCommerce plugin's connect step.
 *
 * `shopify app dev` gives the app a new tunnel URL on every run, so the endpoint is checked again whenever the app
 * starts, opens or receives an order, and re-registered when the URL has changed.
 */

export type ClientFactory = (apiKey: string) => DualPayClient;

export function hashKey(apiKey: string): string {
  return createHash("sha256").update(apiKey.trim()).digest("hex");
}

/** The URL DualPay delivers this shop's events to. The shop is in the query so the app knows which secret to use. */
export function dualpayWebhookUrl(appUrl: string, shop: string): string {
  // Normalised with WHATWG URL serialisation, so the stored URL and the one DualPay lists compare equal.
  return new URL(`${appUrl.replace(/\/+$/, "")}/webhooks/dualpay?shop=${encodeURIComponent(shop)}`).toString();
}

export function isConnected(settings: ShopSettings | null, appUrl: string): boolean {
  return Boolean(
    appUrl &&
      settings?.apiKey &&
      settings.webhookSecret &&
      settings.webhookUrl === dualpayWebhookUrl(appUrl, settings.shop) &&
      settings.webhookKeyHash === hashKey(settings.apiKey),
  );
}

/**
 * Makes sure DualPay sends this shop's events to the current app URL, registering a new endpoint if the URL or the
 * key changed. Returns true when it registered a new endpoint. Does nothing (and makes no request) when the
 * stored endpoint is current.
 *
 * @throws DualPayApiError when DualPay refuses the key or the endpoint.
 */
export async function ensureWebhookEndpoint(opts: {
  store: DualPayStore;
  shop: string;
  appUrl: string;
  clientFor: ClientFactory;
  force?: boolean;
}): Promise<boolean> {
  const { store, shop, appUrl, clientFor } = opts;
  const settings = await store.getShop(shop);
  if (!settings?.apiKey) return false;
  if (!appUrl) throw new DualPayApiError("the app URL is not set (SHOPIFY_APP_URL), so webhooks cannot be registered", 0);
  if (!opts.force && isConnected(settings, appUrl)) return false;

  const url = dualpayWebhookUrl(appUrl, shop);
  const keyHash = hashKey(settings.apiKey);
  const client = clientFor(settings.apiKey);

  // Remove the endpoint this app registered before (an old tunnel URL), if it belongs to the same DualPay account.
  if (settings.webhookEndpointId && settings.webhookKeyHash === keyHash) {
    await deleteQuietly(client, settings.webhookEndpointId);
  }
  // Replace any endpoint already pointing at this URL: its secret is not stored, so its events cannot be verified.
  for (const endpoint of await client.listWebhookEndpoints()) {
    if (endpoint.url === url && endpoint.id !== settings.webhookEndpointId) await deleteQuietly(client, endpoint.id);
  }

  let endpoint;
  try {
    endpoint = await client.createWebhookEndpoint(url);
  } catch (e) {
    if (e instanceof DualPayApiError) {
      throw new DualPayApiError(
        `could not set up webhooks for ${url}: ${e.message}. DualPay must be able to reach that address, and an account can have at most 10 endpoints added by apps (delete unused ones under Developers in the DualPay dashboard).`,
        e.status,
        e.code,
      );
    }
    throw e;
  }
  if (!endpoint.secret) throw new DualPayApiError("DualPay did not return a signing secret for the new endpoint", 0);
  await store.saveShop(shop, {
    webhookEndpointId: endpoint.id,
    webhookUrl: url,
    webhookSecret: endpoint.secret,
    webhookKeyHash: keyHash,
  });
  return true;
}

async function deleteQuietly(client: DualPayClient, id: string) {
  try {
    await client.deleteWebhookEndpoint(id);
  } catch (e) {
    // Already gone (404) is fine; anything else is not worth failing the connection for.
    if (!(e instanceof DualPayApiError)) throw e;
  }
}

/**
 * Saves new settings from the settings page. A changed API key is checked first; then the webhook endpoint is
 * registered. Returns an error message for the merchant, or null on success.
 */
export async function saveSettings(opts: {
  store: DualPayStore;
  shop: string;
  appUrl: string;
  clientFor: ClientFactory;
  apiKey?: string;
  gatewayName: string;
  linkLifetimeHours: number;
}): Promise<{ ok: true; registered: boolean } | { ok: false; error: string }> {
  const { store, shop, clientFor } = opts;
  const prev = await store.getShop(shop);
  const newKey = opts.apiKey?.trim() ?? "";
  const keyChanged = newKey !== "" && newKey !== prev?.apiKey;

  if (keyChanged) {
    if (!/^dp_(test|live)_[A-Za-z0-9_-]+$/.test(newKey)) {
      return { ok: false, error: "That does not look like a DualPay API key. It starts with dp_test_." };
    }
    try {
      await clientFor(newKey).checkKey();
    } catch (e) {
      if (e instanceof DualPayApiError && e.status === 401) {
        return {
          ok: false,
          error: "DualPay did not accept the API key. Check that you copied all of it and that it has not been revoked.",
        };
      }
      return { ok: false, error: `Could not check the API key: ${e instanceof Error ? e.message : String(e)}` };
    }
    // The old key's endpoint would keep receiving events nobody verifies; remove it while we still have that key.
    if (prev?.apiKey && prev.webhookEndpointId) await deleteQuietly(clientFor(prev.apiKey), prev.webhookEndpointId);
  }

  await store.saveShop(shop, {
    gatewayName: opts.gatewayName.trim(),
    linkLifetimeHours: clampLifetime(opts.linkLifetimeHours),
    ...(keyChanged
      ? { apiKey: newKey, webhookEndpointId: null, webhookUrl: null, webhookSecret: null, webhookKeyHash: null }
      : {}),
  });

  const current = await store.getShop(shop);
  if (!current?.apiKey) return { ok: false, error: "Enter your DualPay API key to connect." };
  try {
    const registered = await ensureWebhookEndpoint({ store, shop, appUrl: opts.appUrl, clientFor });
    return { ok: true, registered };
  } catch (e) {
    return { ok: false, error: `Saved, but ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Payment link lifetime in hours: at least 1, at most 168 (DualPay's 7-day limit). */
export function clampLifetime(hours: number): number {
  if (!Number.isFinite(hours)) return 24;
  return Math.min(168, Math.max(1, Math.round(hours)));
}

/**
 * Writes the app's current URL to a shop metafield (dualpay.app_url). The checkout extension reads it to know where to
 * fetch the payment link from, since the dev tunnel URL changes on every run.
 */
export async function publishAppUrl(opts: {
  store: DualPayStore;
  shop: string;
  appUrl: string;
  admin: ShopifyAdmin;
}): Promise<boolean> {
  const { store, shop, appUrl, admin } = opts;
  if (!appUrl) return false;
  const settings = await store.getShop(shop);
  if (settings?.appUrlPublished === appUrl) return false;
  const { id } = await admin.getShop();
  await admin.setMetafields(id, { app_url: appUrl.replace(/\/+$/, "") });
  await store.saveShop(shop, { appUrlPublished: appUrl });
  return true;
}
