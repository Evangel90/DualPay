<?php
/**
 * Offers DualPay in WooCommerce's block checkout. Payment itself goes through WC_Gateway_DualPay::process_payment.
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || exit;

use Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType;

final class DualPay_Blocks extends AbstractPaymentMethodType {
	protected $name = 'dualpay';

	public function initialize() {
		$this->settings = get_option( 'woocommerce_dualpay_settings', array() );
	}

	public function is_active() {
		$gateways = WC()->payment_gateways() ? WC()->payment_gateways()->payment_gateways() : array();
		return isset( $gateways['dualpay'] ) && $gateways['dualpay']->is_available();
	}

	public function get_payment_method_script_handles() {
		wp_register_script(
			'dualpay-blocks',
			plugins_url( 'assets/blocks.js', DUALPAY_WC_FILE ),
			array( 'wc-blocks-registry', 'wc-settings', 'wp-element', 'wp-html-entities' ),
			DUALPAY_WC_VERSION,
			true
		);
		return array( 'dualpay-blocks' );
	}

	public function get_payment_method_data() {
		return array(
			'title'       => $this->get_setting( 'title' ),
			'description' => $this->get_setting( 'description' ),
			'supports'    => array( 'products' ),
		);
	}
}
