#!/bin/sh
# Builds the installable plugin zip: plugins/woocommerce/dualpay-for-woocommerce.zip
set -e
cd "$(dirname "$0")"
rm -f dualpay-for-woocommerce.zip
zip -rq dualpay-for-woocommerce.zip dualpay-for-woocommerce -x '*.DS_Store'
echo "built $(pwd)/dualpay-for-woocommerce.zip"
