#!/bin/sh
# Builds the installable plugin zip: plugins/woocommerce/dualpay-for-woocommerce.zip (git ignores it).
# The tests are left out of the zip.
set -e
cd "$(dirname "$0")"
rm -f dualpay-for-woocommerce.zip
zip -rq dualpay-for-woocommerce.zip dualpay-for-woocommerce -x 'dualpay-for-woocommerce/tests/*' '*.DS_Store'
echo "built $(pwd)/dualpay-for-woocommerce.zip"
