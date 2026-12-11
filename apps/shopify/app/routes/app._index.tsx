import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { appUrl, clientFor, dualpayStore, syncShop } from "../dualpay/services.server";
import { isConnected, dualpayWebhookUrl, publishAppUrl, saveSettings } from "../dualpay/connect";
import { dualpayApiBase } from "../dualpay/client";
import { DEFAULT_GATEWAY_NAME, isSupportedCurrency } from "../dualpay/gateway";
import { ShopifyAdmin } from "../dualpay/shopify-admin";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  // Opening the app re-registers the webhook endpoint if the app URL changed (a new `shopify app dev` tunnel).
  await syncShop(shop, admin.graphql);

  const settings = await dualpayStore.getShop(shop);
  let currency: string | null = null;
  try {
    currency = (await new ShopifyAdmin(admin.graphql).getShop()).currencyCode;
  } catch (e) {
    console.error("DualPay: could not read the shop currency", e);
  }
  const orders = await dualpayStore.listRecentOrders(shop, 10);
  const url = appUrl();

  return {
    shop,
    hasKey: Boolean(settings?.apiKey),
    keyHint: settings?.apiKey ? `${settings.apiKey.slice(0, 9)}…${settings.apiKey.slice(-4)}` : "",
    gatewayName: settings?.gatewayName || DEFAULT_GATEWAY_NAME,
    linkLifetimeHours: settings?.linkLifetimeHours ?? 24,
    connected: isConnected(settings, url),
    webhookEndpointId: settings?.webhookEndpointId ?? null,
    webhookUrl: url ? dualpayWebhookUrl(url, shop) : null,
    currency,
    currencyOk: currency === null || isSupportedCurrency(currency),
    dashboardUrl: `${dualpayApiBase()}/dashboard/developers`,
    orders: orders.map((o) => ({
      orderName: o.orderName,
      orderId: o.orderId,
      invoiceId: o.invoiceId,
      amount: o.amount,
      status: o.status,
      checkoutUrl: o.checkoutUrl,
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const form = await request.formData();
  const result = await saveSettings({
    store: dualpayStore,
    shop: session.shop,
    appUrl: appUrl(),
    clientFor,
    apiKey: String(form.get("apiKey") ?? ""),
    gatewayName: String(form.get("gatewayName") ?? "") || DEFAULT_GATEWAY_NAME,
    linkLifetimeHours: Number(form.get("linkLifetimeHours") ?? 24),
  });
  try {
    await publishAppUrl({ store: dualpayStore, shop: session.shop, appUrl: appUrl(), admin: new ShopifyAdmin(admin.graphql) });
  } catch (e) {
    console.error("DualPay: could not publish the app URL", e);
  }
  return result.ok
    ? { ok: true as const, message: "Connected to DualPay. Webhooks are set up for this store." }
    : { ok: false as const, message: result.error };
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  expired: "Link expired",
  mismatch: "Check amount",
};

export default function Settings() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const saving = useNavigation().state === "submitting";

  return (
    <s-page heading="DualPay">
      {result && (
        <s-banner tone={result.ok ? "success" : "critical"} heading={result.ok ? "Saved" : "Not connected"}>
          {result.message}
        </s-banner>
      )}
      {!data.currencyOk && (
        <s-banner tone="warning" heading="Store currency not supported">
          Your store currency is {data.currency}. Customers pay in tUSD8 at one tUSD8 per US dollar, so DualPay creates
          payment links only for orders in USD. Orders in other currencies get the tag dualpay-unsupported-currency.
        </s-banner>
      )}

      <s-section heading="Connection">
        {data.connected ? (
          <s-paragraph>
            <s-badge tone="success">Connected</s-badge> DualPay sends payment events (endpoint {data.webhookEndpointId})
            to {data.webhookUrl}. Orders are marked paid when a signed payment event arrives with the right amount.
          </s-paragraph>
        ) : data.hasKey ? (
          <s-paragraph>
            <s-badge tone="critical">Not connected</s-badge> Webhooks are not set up, so orders cannot be marked paid.
            Save the settings to try again.
          </s-paragraph>
        ) : (
          <s-paragraph>
            Enter your DualPay API key to connect. Create one under Developers in the{" "}
            <s-link href={data.dashboardUrl} target="_blank">
              DualPay dashboard
            </s-link>
            . It starts with dp_test_.
          </s-paragraph>
        )}

        <Form method="post">
          <s-stack gap="base">
            <s-password-field
              name="apiKey"
              label="DualPay API key"
              placeholder={data.hasKey ? `Saved (${data.keyHint}). Leave empty to keep it.` : "dp_test_…"}
              autocomplete="off"
              details="Saving checks the key and registers this app's webhook endpoint with DualPay."
            />
            <s-text-field
              name="gatewayName"
              label="Payment method name"
              defaultValue={data.gatewayName}
              details="The exact name of the manual payment method you created in Settings, Payments. Any payment method whose name contains the word DualPay also counts."
            />
            <s-number-field
              name="linkLifetimeHours"
              label="Payment link lifetime (hours)"
              defaultValue={String(data.linkLifetimeHours)}
              min={1}
              max={168}
              details="How long the customer has to pay, up to 168 hours (7 days). After that the order is tagged dualpay-unpaid. It is not cancelled."
            />
            <s-button type="submit" variant="primary" {...(saving ? { loading: true } : {})}>
              Save
            </s-button>
          </s-stack>
        </Form>
      </s-section>

      <s-section heading="Recent DualPay orders">
        {data.orders.length === 0 ? (
          <s-paragraph>No orders paid with DualPay yet.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>Order</s-table-header>
              <s-table-header>Amount</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Invoice</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.orders.map((o) => (
                <s-table-row key={o.orderId}>
                  <s-table-cell>
                    <s-link href={`shopify://admin/orders/${o.orderId}`} target="_top">
                      {o.orderName}
                    </s-link>
                  </s-table-cell>
                  <s-table-cell>{o.amount} tUSD8</s-table-cell>
                  <s-table-cell>{STATUS_LABEL[o.status] ?? o.status}</s-table-cell>
                  <s-table-cell>
                    <s-link href={o.checkoutUrl} target="_blank">
                      {o.invoiceId}
                    </s-link>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>

      <s-section slot="aside" heading="Set up">
        <s-ordered-list>
          <s-list-item>
            In Settings, Payments, Manual payment methods, add a custom method named &quot;{data.gatewayName}&quot;.
          </s-list-item>
          <s-list-item>Enter your DualPay API key here and save.</s-list-item>
          <s-list-item>
            In Settings, Checkout, Customize, add the &quot;DualPay payment button&quot; block to the Thank you and
            Order status pages.
          </s-list-item>
          <s-list-item>Place a test order with that payment method and pay it on the QDay Aevum testnet.</s-list-item>
        </s-ordered-list>
      </s-section>
      <s-section slot="aside" heading="How payment works">
        <s-paragraph>
          The order is created as Payment pending. DualPay creates an invoice for the order total in tUSD8 and the
          customer pays it from the Complete payment button. When DualPay confirms the payment on chain, the app marks
          the order paid. A signed DualPay webhook is the only thing that marks an order paid.
        </s-paragraph>
      </s-section>
      <s-section slot="aside" heading="Refunds">
        <s-paragraph>
          A refund you record in Shopify on a DualPay order is sent to DualPay, which returns the tUSD8 from your
          payout address to the customer&apos;s wallet. First enable refunds once: in the DualPay dashboard open
          Account &gt; Refunds and click Enable refunds (two signatures, no gas). Until then the order note says the refund was refused.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
