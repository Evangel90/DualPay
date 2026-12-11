#!/bin/sh
# Installs WordPress + WooCommerce, activates DualPay, creates a test product and connects the store to DualPay.
set -e

if ! wp core is-installed 2>/dev/null; then
  wp core install --url="http://localhost:8088" --title="DualPay Test Store" \
    --admin_user=admin --admin_password=admin --admin_email=admin@example.com --skip-email
fi
wp rewrite structure '/%postname%/' --hard
wp plugin is-installed woocommerce || wp plugin install woocommerce
wp plugin activate woocommerce dualpay-for-woocommerce

wp option update woocommerce_currency USD
wp option update woocommerce_default_country US:CA
wp option update woocommerce_coming_soon no
wp option update woocommerce_onboarding_profile '{"skipped":true}' --format=json
# WooCommerce's own `wp wc` commands crash on some wp-cli builds, so call its PHP API directly.
wp eval 'WC_Install::create_pages();'

# The checkout page WooCommerce creates is the block checkout. Add a classic one too.
if [ -z "$(wp post list --post_type=page --name=classic-checkout --format=ids)" ]; then
  wp post create --post_type=page --post_status=publish --post_title="Classic checkout" \
    --post_name=classic-checkout --post_content="[woocommerce_checkout]"
fi

# Where DualPay sends webhooks, if it cannot reach the store at its own address (http://localhost:8088).
if [ -n "${DUALPAY_WEBHOOK_URL}" ]; then
  wp config set DUALPAY_WEBHOOK_URL "${DUALPAY_WEBHOOK_URL}" --type=constant
else
  wp config delete DUALPAY_WEBHOOK_URL --type=constant 2>/dev/null || true
fi

# Gateway settings. Credentials come from the environment, never from this file.
wp option update woocommerce_dualpay_settings --format=json "$(cat <<JSON
{
  "enabled": "yes",
  "title": "Pay with tUSD8 (DualPay)",
  "description": "You will be taken to DualPay to pay with your wallet in tUSD8 on QDay Aevum.",
  "api_base": "${DUALPAY_API_BASE}",
  "api_key": "${DUALPAY_API_KEY}",
  "link_lifetime": "60"
}
JSON
)"

if [ -z "$(wp post list --post_type=product --format=ids)" ]; then
  wp eval '
    $p = new WC_Product_Simple();
    $p->set_name( "Test T-Shirt" );
    $p->set_regular_price( "4.50" );
    $p->set_virtual( true );
    $p->set_status( "publish" );
    echo "Created product " . $p->save() . "\n";
  '
fi

# What saving the settings in the admin does: check the key and register the store's webhook endpoint.
if [ -n "${DUALPAY_API_KEY}" ]; then
  wp eval '
    $gateway = WC()->payment_gateways()->payment_gateways()["dualpay"];
    try {
      $gateway->connect();
      $hook = get_option( WC_Gateway_DualPay::WEBHOOK_OPTION );
      echo "Connected to DualPay. Webhook endpoint " . $hook["id"] . " sends events to " . $hook["url"] . "\n";
    } catch ( DualPay_API_Error $e ) {
      fwrite( STDERR, "Could not connect to DualPay: " . $e->getMessage() . "\n" );
      exit( 1 );
    }
  '
else
  echo "DUALPAY_API_KEY is not set: add an API key under WooCommerce > Settings > Payments > DualPay."
fi

echo
echo "Shop:              http://localhost:8088/shop/"
echo "Classic checkout:  http://localhost:8088/classic-checkout/"
echo "Admin:             http://localhost:8088/wp-admin  (admin / admin)"
