<?php
defined( 'ABSPATH' ) || exit;

use Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType;

/**
 * Makes DualPay selectable in the block-based checkout.
 */
final class DualPay_Blocks_Support extends AbstractPaymentMethodType {

	protected $name = 'dualpay';

	public function initialize() {
		$this->settings = get_option( 'woocommerce_dualpay_settings', array() );
	}

	public function is_active() {
		$gateways = WC()->payment_gateways()->payment_gateways();
		return isset( $gateways['dualpay'] ) && $gateways['dualpay']->is_available();
	}

	public function get_payment_method_script_handles() {
		wp_register_script(
			'dualpay-blocks',
			plugins_url( 'assets/js/blocks.js', DUALPAY_WC_FILE ),
			array( 'wc-blocks-registry', 'wc-settings', 'wp-element', 'wp-html-entities' ),
			DUALPAY_WC_VERSION,
			true
		);
		return array( 'dualpay-blocks' );
	}

	public function get_payment_method_data() {
		return array(
			'title'       => $this->get_setting( 'title', 'Pay with tUSD8 (DualPay)' ),
			'description' => $this->get_setting( 'description', '' ),
			'supports'    => array( 'products' ),
		);
	}
}
