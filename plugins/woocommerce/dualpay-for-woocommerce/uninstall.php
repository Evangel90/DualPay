<?php
/**
 * Removes the plugin's settings. Orders keep their DualPay notes and meta.
 *
 * @package DualPay
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'woocommerce_dualpay_settings' );
delete_option( 'dualpay_webhook' );
