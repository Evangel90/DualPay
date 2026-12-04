<?php
/**
 * Plugin Name: DualPay for WooCommerce
 * Description: Accept tUSD8 on the QDay Aevum testnet. Customers pay on DualPay's hosted checkout; funds go straight to your wallet.
 * Version: 0.1.0
 * Author: DualPay
 * License: MIT
 * Requires Plugins: woocommerce
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * WC requires at least: 8.0
 * Text Domain: dualpay
 */

defined( 'ABSPATH' ) || exit;

define( 'DUALPAY_WC_VERSION', '0.1.0' );
define( 'DUALPAY_WC_FILE', __FILE__ );
define( 'DUALPAY_WC_DIR', plugin_dir_path( __FILE__ ) );

// Works with High-Performance Order Storage and the block-based cart/checkout.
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
		require_once DUALPAY_WC_DIR . 'includes/class-dualpay-api.php';
		require_once DUALPAY_WC_DIR . 'includes/class-wc-gateway-dualpay.php';
		require_once DUALPAY_WC_DIR . 'includes/class-dualpay-webhook.php';

		add_filter(
			'woocommerce_payment_gateways',
			function ( $gateways ) {
				$gateways[] = 'WC_Gateway_DualPay';
				return $gateways;
			}
		);

		DualPay_Webhook::init();
	}
);

// Block-based checkout.
add_action(
	'woocommerce_blocks_loaded',
	function () {
		if ( ! class_exists( \Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType::class ) ) {
			return;
		}
		require_once DUALPAY_WC_DIR . 'includes/class-dualpay-blocks.php';
		add_action(
			'woocommerce_blocks_payment_method_type_registration',
			function ( $registry ) {
				$registry->register( new DualPay_Blocks_Support() );
			}
		);
	}
);

add_filter(
	'plugin_action_links_' . plugin_basename( __FILE__ ),
	function ( $links ) {
		$url = admin_url( 'admin.php?page=wc-settings&tab=checkout&section=dualpay' );
		array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'dualpay' ) . '</a>' );
		return $links;
	}
);
