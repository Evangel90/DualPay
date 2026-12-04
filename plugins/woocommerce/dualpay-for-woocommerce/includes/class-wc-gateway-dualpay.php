<?php
defined( 'ABSPATH' ) || exit;

/**
 * DualPay payment gateway: creates a tUSD8 invoice for the order and sends the
 * customer to DualPay's hosted checkout. The order completes when DualPay's
 * signed invoice.paid webhook arrives.
 *
 * Currency note: tUSD8 is treated as worth exactly 1 USD. The invoice amount is the
 * order total, unchanged. The gateway is only offered when the store currency is USD.
 */
class WC_Gateway_DualPay extends WC_Payment_Gateway {

	const META_INVOICE_ID   = '_dualpay_invoice_id';
	const META_CHECKOUT_URL = '_dualpay_checkout_url';
	const META_TX_HASH      = '_dualpay_tx_hash';

	public function __construct() {
		$this->id                 = 'dualpay';
		$this->method_title       = __( 'DualPay (tUSD8)', 'dualpay' );
		$this->method_description = __( 'Customers pay in tUSD8 on the QDay Aevum testnet through DualPay\'s hosted checkout. Funds settle directly to your wallet.', 'dualpay' );
		$this->has_fields         = false;
		$this->supports           = array( 'products', 'refunds' );

		$this->init_form_fields();
		$this->init_settings();

		$this->title       = $this->get_option( 'title' );
		$this->description = $this->get_option( 'description' );

		add_action( 'woocommerce_update_options_payment_gateways_' . $this->id, array( $this, 'process_admin_options' ) );
		add_action( 'woocommerce_thankyou_' . $this->id, array( $this, 'thankyou_page' ) );
	}

	public function init_form_fields() {
		$this->form_fields = array(
			'enabled'        => array(
				'title'   => __( 'Enable/Disable', 'dualpay' ),
				'type'    => 'checkbox',
				'label'   => __( 'Enable DualPay', 'dualpay' ),
				'default' => 'no',
			),
			'title'          => array(
				'title'   => __( 'Title', 'dualpay' ),
				'type'    => 'text',
				'default' => __( 'Pay with tUSD8 (DualPay)', 'dualpay' ),
			),
			'description'    => array(
				'title'   => __( 'Description', 'dualpay' ),
				'type'    => 'textarea',
				'default' => __( 'You will be taken to DualPay to pay with your wallet in tUSD8 on QDay Aevum.', 'dualpay' ),
			),
			'api_base_url'   => array(
				'title'       => __( 'API base URL', 'dualpay' ),
				'type'        => 'text',
				'description' => __( 'Address of your DualPay server as this WordPress server reaches it, e.g. https://pay.example.com', 'dualpay' ),
				'default'     => '',
			),
			'api_key'        => array(
				'title'       => __( 'API key', 'dualpay' ),
				'type'        => 'password',
				'description' => __( 'From the DualPay dashboard, under API keys.', 'dualpay' ),
				'default'     => '',
			),
			'webhook_secret' => array(
				'title'       => __( 'Webhook signing secret', 'dualpay' ),
				'type'        => 'password',
				'description' => sprintf(
					/* translators: %s: webhook URL */
					__( 'From the DualPay dashboard, under Webhooks. Set the endpoint URL there to: %s', 'dualpay' ),
					'<code>' . esc_html( rest_url( 'dualpay/v1/webhook' ) ) . '</code>'
				),
				'default'     => '',
			),
			'expiry_minutes' => array(
				'title'       => __( 'Time to pay (minutes)', 'dualpay' ),
				'type'        => 'number',
				'description' => __( 'Unpaid orders are cancelled when the invoice expires.', 'dualpay' ),
				'default'     => '60',
				'custom_attributes' => array( 'min' => '5', 'max' => '10080' ),
			),
		);
	}

	public function api() {
		return new DualPay_API( $this->get_option( 'api_base_url' ), $this->get_option( 'api_key' ) );
	}

	/** Only offered for USD, because tUSD8 is taken 1:1 with the US dollar. */
	public function is_available() {
		return parent::is_available() && 'USD' === get_woocommerce_currency() && '' !== $this->get_option( 'api_key' );
	}

	public function admin_options() {
		if ( 'USD' !== get_woocommerce_currency() ) {
			echo '<div class="notice notice-warning inline"><p>' . esc_html__( 'DualPay is only offered at checkout when the store currency is USD: tUSD8 is charged 1:1 with the order total.', 'dualpay' ) . '</p></div>';
		}
		parent::admin_options();
	}

	/**
	 * Creates the invoice and redirects to the hosted checkout.
	 *
	 * @param int $order_id
	 * @return array
	 */
	public function process_payment( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( 'USD' !== $order->get_currency() ) {
			wc_add_notice( __( 'DualPay can only take payment for orders in USD.', 'dualpay' ), 'error' );
			return array( 'result' => 'failure' );
		}

		$minutes = max( 5, (int) $this->get_option( 'expiry_minutes', 60 ) );
		$invoice = $this->api()->create_invoice(
			array(
				// 1 tUSD8 = 1 USD: the order total is used as the tUSD8 amount.
				'amount'      => wc_format_decimal( $order->get_total(), 2 ),
				'description' => sprintf( 'Order #%s at %s', $order->get_order_number(), wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ) ),
				'metadata'    => array(
					'source'    => 'woocommerce',
					'order_id'  => (string) $order->get_id(),
					'order_key' => $order->get_order_key(),
				),
				'return_url'  => $this->get_return_url( $order ),
				'expires_in'  => $minutes * 60,
			),
			// One invoice per order and total: a double submit returns the same invoice.
			'wc-' . md5( home_url() ) . '-' . $order->get_id() . '-' . md5( $order->get_order_key() . $order->get_total() )
		);

		if ( is_wp_error( $invoice ) ) {
			wc_get_logger()->error( 'Invoice creation failed: ' . $invoice->get_error_message(), array( 'source' => 'dualpay' ) );
			wc_add_notice( __( 'Could not start the tUSD8 payment. Please try again or choose another method.', 'dualpay' ), 'error' );
			return array( 'result' => 'failure' );
		}

		$order->update_meta_data( self::META_INVOICE_ID, $invoice['id'] );
		$order->update_meta_data( self::META_CHECKOUT_URL, $invoice['checkout_url'] );
		$order->update_status(
			'on-hold',
			sprintf(
				/* translators: 1: invoice id, 2: amount */
				__( 'Awaiting tUSD8 payment. DualPay invoice %1$s for %2$s tUSD8.', 'dualpay' ),
				$invoice['id'],
				$invoice['amount']
			)
		);
		$order->save();

		if ( WC()->cart ) {
			WC()->cart->empty_cart();
		}

		return array(
			'result'   => 'success',
			'redirect' => $invoice['checkout_url'],
		);
	}

	/**
	 * Refund from the WooCommerce admin: asks DualPay to send tUSD8 back to the payer.
	 *
	 * @return bool|WP_Error
	 */
	public function process_refund( $order_id, $amount = null, $reason = '' ) {
		$order      = wc_get_order( $order_id );
		$invoice_id = $order ? $order->get_meta( self::META_INVOICE_ID ) : '';
		if ( ! $invoice_id ) {
			return new WP_Error( 'dualpay_no_invoice', __( 'This order has no DualPay invoice.', 'dualpay' ) );
		}
		if ( null === $amount || (float) $amount <= 0 ) {
			return new WP_Error( 'dualpay_bad_amount', __( 'Enter a refund amount.', 'dualpay' ) );
		}

		$refund = $this->api()->refund_invoice( $invoice_id, wc_format_decimal( $amount, 2 ) );
		if ( is_wp_error( $refund ) ) {
			return $refund;
		}
		$order->add_order_note(
			sprintf(
				/* translators: 1: amount, 2: transaction hash */
				__( 'Refund of %1$s tUSD8 submitted on-chain. Transaction: %2$s', 'dualpay' ),
				$refund['amount'],
				$refund['tx_hash']
			)
		);
		return true;
	}

	/**
	 * Applies the invoice's current state to the order. Used by the webhook and, as a
	 * fallback when webhooks cannot reach this site, by the thank-you page.
	 *
	 * @param WC_Order $order
	 * @param array    $invoice Invoice object from the API or a webhook.
	 */
	public static function apply_invoice( $order, array $invoice ) {
		if ( $order->get_meta( self::META_INVOICE_ID ) !== $invoice['id'] ) {
			return; // Stale invoice from an earlier checkout attempt.
		}
		$status = $invoice['status'];

		if ( in_array( $status, array( 'paid', 'partially_refunded', 'refunded' ), true ) && ! $order->is_paid() && ! $order->get_meta( self::META_TX_HASH ) ) {
			$tx_hash = $invoice['payment']['tx_hash'];
			$order->update_meta_data( self::META_TX_HASH, $tx_hash );
			$order->add_order_note(
				sprintf(
					/* translators: 1: amount, 2: payer address, 3: explorer URL */
					__( 'Paid %1$s tUSD8 by %2$s. %3$s', 'dualpay' ),
					$invoice['amount'],
					$invoice['payment']['payer'],
					$invoice['payment']['explorer_url']
				)
			);
			$order->payment_complete( $tx_hash );
		}

		if ( 'expired' === $status && $order->has_status( array( 'on-hold', 'pending' ) ) ) {
			$order->update_status( 'cancelled', __( 'DualPay invoice expired before it was paid.', 'dualpay' ) );
		}

		if ( in_array( $status, array( 'partially_refunded', 'refunded' ), true ) ) {
			self::record_external_refund( $order, $invoice );
		}
	}

	/**
	 * Mirrors refunds made outside WooCommerce (e.g. from the DualPay dashboard). Refunds
	 * started in the WooCommerce admin are already recorded, so only a shortfall is added.
	 */
	private static function record_external_refund( $order, array $invoice ) {
		$missing = round( (float) $invoice['refunded_amount'] - (float) $order->get_total_refunded(), 2 );
		if ( $missing <= 0 ) {
			return;
		}
		$refund = wc_create_refund(
			array(
				'order_id'       => $order->get_id(),
				'amount'         => $missing,
				'reason'         => __( 'Refunded in tUSD8 via DualPay', 'dualpay' ),
				'refund_payment' => false,
			)
		);
		if ( is_wp_error( $refund ) ) {
			$order->add_order_note( 'DualPay refund could not be recorded: ' . $refund->get_error_message() );
		}
	}

	/** Thank-you page: sync once in case the webhook is late, and offer the pay link if still unpaid. */
	public function thankyou_page( $order_id ) {
		$order      = wc_get_order( $order_id );
		$invoice_id = $order ? $order->get_meta( self::META_INVOICE_ID ) : '';
		if ( ! $invoice_id ) {
			return;
		}
		if ( $order->has_status( 'on-hold' ) ) {
			$invoice = $this->api()->get_invoice( $invoice_id );
			if ( ! is_wp_error( $invoice ) ) {
				self::apply_invoice( $order, $invoice );
				$order = wc_get_order( $order_id );
			}
		}
		if ( $order->has_status( 'on-hold' ) ) {
			printf(
				'<p class="dualpay-pending">%s <a class="button" href="%s">%s</a></p>',
				esc_html__( 'We have not received your tUSD8 payment yet.', 'dualpay' ),
				esc_url( $order->get_meta( self::META_CHECKOUT_URL ) ),
				esc_html__( 'Complete payment', 'dualpay' )
			);
		} elseif ( $order->get_meta( self::META_TX_HASH ) ) {
			printf(
				'<p class="dualpay-paid">%s <code>%s</code></p>',
				esc_html__( 'Paid in tUSD8. Transaction:', 'dualpay' ),
				esc_html( $order->get_meta( self::META_TX_HASH ) )
			);
		}
	}
}
