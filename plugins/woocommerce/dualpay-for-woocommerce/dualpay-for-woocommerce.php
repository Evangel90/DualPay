<?php
/**
 * Plugin Name:          DualPay for WooCommerce
 * Description:          Accept tUSD8 on the QDay Aevum testnet. Customers pay on DualPay's checkout page; the order total goes straight to your own payout address.
 * Version:              0.2.0
 * Requires at least:    6.5
 * Requires PHP:         8.1
 * Requires Plugins:     woocommerce
 * WC requires at least: 8.5
 * WC tested up to:      11.2
 * Author:               DualPay
 * License:              MIT
 * Text Domain:          dualpay-for-woocommerce
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || exit;

const DUALPAY_WC_VERSION = '0.2.0';
const DUALPAY_WC_FILE    = __FILE__;

// Works with WooCommerce's order tables (HPOS) and the block checkout.
add_action(
	'before_woocommerce_init',
	function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
		}
	}
);

add_action(
	'plugins_loaded',
	function () {
		if ( ! class_exists( 'WC_Payment_Gateway' ) ) {
			return;
		}
		require_once __DIR__ . '/includes/class-dualpay-signature.php';
		require_once __DIR__ . '/includes/class-dualpay-amount.php';
		require_once __DIR__ . '/includes/class-dualpay-api.php';
		require_once __DIR__ . '/includes/class-dualpay-orders.php';
		require_once __DIR__ . '/includes/class-wc-gateway-dualpay.php';
		require_once __DIR__ . '/includes/class-dualpay-webhook.php';

		add_filter(
			'woocommerce_payment_gateways',
			function ( $gateways ) {
				$gateways[] = WC_Gateway_DualPay::class;
				return $gateways;
			}
		);
		DualPay_Webhook::register();
		DualPay_Orders::register();
	}
);

add_action(
	'woocommerce_blocks_loaded',
	function () {
		if ( ! class_exists( \Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType::class ) ) {
			return;
		}
		require_once __DIR__ . '/includes/class-dualpay-blocks.php';
		add_action(
			'woocommerce_blocks_payment_method_type_registration',
			function ( \Automattic\WooCommerce\Blocks\Payments\PaymentMethodRegistry $registry ) {
				$registry->register( new DualPay_Blocks() );
			}
		);
	}
);

add_filter(
	'plugin_action_links_' . plugin_basename( __FILE__ ),
	function ( $links ) {
		$url = admin_url( 'admin.php?page=wc-settings&tab=checkout&section=dualpay' );
		array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'dualpay-for-woocommerce' ) . '</a>' );
		return $links;
	}
);
