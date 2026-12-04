#!/bin/sh
# Installs WordPress + WooCommerce, activates DualPay and creates a test product.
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

# Gateway settings. Credentials come from the environment, never from this file.
wp option update woocommerce_dualpay_settings --format=json "$(cat <<JSON
{
  "enabled": "yes",
  "title": "Pay with tUSD8 (DualPay)",
  "description": "You will be taken to DualPay to pay with your wallet in tUSD8 on QDay Aevum.",
  "api_base_url": "${DUALPAY_API_BASE_URL}",
  "api_key": "${DUALPAY_API_KEY}",
  "webhook_secret": "${DUALPAY_WEBHOOK_SECRET}",
  "expiry_minutes": "60"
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

echo
echo "Shop:          http://localhost:8088/shop/"
echo "Admin:         http://localhost:8088/wp-admin  (admin / admin)"
echo "Webhook URL:   http://localhost:8088/wp-json/dualpay/v1/webhook"
echo "               (from a DualPay server in Docker use http://host.docker.internal:8088/wp-json/dualpay/v1/webhook)"
