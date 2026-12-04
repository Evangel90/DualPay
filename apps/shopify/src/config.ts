function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  get clientId() {
    return required("SHOPIFY_CLIENT_ID");
  },
  get clientSecret() {
    return required("SHOPIFY_CLIENT_SECRET");
  },
  get appUrl() {
    return required("SHOPIFY_APP_URL").replace(/\/$/, "");
  },
  /** Orders paid with a manual payment method of this exact name get a DualPay invoice. */
  get paymentMethodName() {
    return process.env.SHOPIFY_PAYMENT_METHOD_NAME || "Pay with tUSD8 (DualPay)";
  },
  get dualpayBaseUrl() {
    return required("DUALPAY_BASE_URL");
  },
  get dualpayApiKey() {
    return required("DUALPAY_API_KEY");
  },
  get dualpayWebhookSecret() {
    return required("DUALPAY_WEBHOOK_SECRET");
  },
  port: Number(process.env.PORT ?? 3300),
  dataFile: process.env.DATA_FILE ?? "data/store.json",
  apiVersion: "2026-10",
  scopes: "read_orders,write_orders",
};
