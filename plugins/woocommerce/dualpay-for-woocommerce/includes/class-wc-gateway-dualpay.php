<?php
/**
 * The DualPay payment gateway.
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || exit;

/**
 * At checkout the order gets a DualPay invoice for its total, and the customer is sent to DualPay's checkout to pay
 * in tUSD8. The order is marked paid only when DualPay confirms the payment (see DualPay_Webhook), never because the
 * customer came back to the store.
 */
class WC_Gateway_DualPay extends WC_Payment_Gateway {
	/** tUSD8 is charged 1:1 with the US dollar, so the store must price in USD. */
	const SUPPORTED_CURRENCIES = array( 'USD' );
	const WEBHOOK_OPTION       = 'dualpay_webhook';

	public function __construct() {
		$this->id                 = 'dualpay';
		$this->method_title       = __( 'DualPay', 'dualpay-for-woocommerce' );
		$this->method_description = __( 'Customers pay the order total in tUSD8 on the QDay Aevum testnet, on DualPay\'s checkout page. The money goes straight to your payout address. DualPay never holds it.', 'dualpay-for-woocommerce' );
		$this->has_fields         = false;
		$this->supports           = array( 'products', 'refunds' );

		$this->init_form_fields();
		$this->init_settings();
		$this->title       = $this->get_option( 'title' );
		$this->description = $this->get_option( 'description' );

		add_action( 'woocommerce_update_options_payment_gateways_' . $this->id, array( $this, 'process_admin_options' ) );
	}

	public function init_form_fields() {
		$this->form_fields = array(
			'enabled'       => array(
				'title'   => __( 'Enable', 'dualpay-for-woocommerce' ),
				'type'    => 'checkbox',
				'label'   => __( 'Accept payments with DualPay', 'dualpay-for-woocommerce' ),
				'default' => 'no',
			),
			'title'         => array(
				'title'       => __( 'Title', 'dualpay-for-woocommerce' ),
				'type'        => 'text',
				'description' => __( 'The payment method name customers see at checkout.', 'dualpay-for-woocommerce' ),
				'default'     => __( 'Pay with tUSD8 (DualPay)', 'dualpay-for-woocommerce' ),
				'desc_tip'    => true,
			),
			'description'   => array(
				'title'       => __( 'Description', 'dualpay-for-woocommerce' ),
				'type'        => 'textarea',
				'description' => __( 'Shown under the title at checkout.', 'dualpay-for-woocommerce' ),
				'default'     => __( 'You will be taken to DualPay to pay with your wallet in tUSD8 on QDay Aevum.', 'dualpay-for-woocommerce' ),
				'desc_tip'    => true,
			),
			'api_base'      => array(
				'title'             => __( 'API base URL', 'dualpay-for-woocommerce' ),
				'type'              => 'text',
				'description'       => sprintf(
					/* translators: %s: the default address */
					__( 'The address of your DualPay server, as this WordPress server reaches it. Leave it empty to use %s.', 'dualpay-for-woocommerce' ),
					'<code>' . esc_html( DualPay_API::base_url() ) . '</code>'
				),
				'default'           => '',
				'placeholder'       => DualPay_API::base_url(),
				'custom_attributes' => array( 'spellcheck' => 'false' ),
			),
			'api_key'       => array(
				'title'       => __( 'API key', 'dualpay-for-woocommerce' ),
				'type'        => 'password',
				'description' => sprintf(
					/* translators: %s: link to the DualPay dashboard */
					__( 'Create one in the %s, on the Developers page. It starts with dp_test_. Saving these settings checks the key and sets up webhooks.', 'dualpay-for-woocommerce' ),
					'<a href="' . esc_url( DualPay_API::base_url( (string) $this->get_option( 'api_base' ) ) . '/dashboard/developers' ) . '" target="_blank" rel="noopener">' . esc_html__( 'DualPay dashboard', 'dualpay-for-woocommerce' ) . '</a>'
				),
				'default'     => '',
			),
			'link_lifetime' => array(
				'title'             => __( 'Payment link lifetime (minutes)', 'dualpay-for-woocommerce' ),
				'type'              => 'number',
				'description'       => __( 'How long the customer has to pay. After that the link expires and the unpaid order is cancelled. 5 to 10080.', 'dualpay-for-woocommerce' ),
				'default'           => '60',
				'desc_tip'          => true,
				'custom_attributes' => array(
					'min' => 5,
					'max' => 10080,
				),
			),
		);
	}

	public function api(): DualPay_API {
		return new DualPay_API( trim( (string) $this->get_option( 'api_key' ) ), DualPay_API::base_url( (string) $this->get_option( 'api_base' ) ) );
	}

	public function is_available() {
		return parent::is_available()
			&& '' !== trim( (string) $this->get_option( 'api_key' ) )
			&& in_array( get_woocommerce_currency(), self::SUPPORTED_CURRENCIES, true );
	}

	/** DualPay's webhook signing secret for this store, set when the settings are saved. */
	public static function webhook_secret(): string {
		$hook = get_option( self::WEBHOOK_OPTION, array() );
		return is_array( $hook ) && isset( $hook['secret'] ) ? (string) $hook['secret'] : '';
	}

	/**
	 * Where DualPay sends events. DUALPAY_WEBHOOK_URL in wp-config.php overrides it, for when DualPay reaches the store
	 * at another address than its own, such as a DualPay server in Docker reaching http://host.docker.internal:8088.
	 */
	public static function webhook_url(): string {
		return defined( 'DUALPAY_WEBHOOK_URL' ) && '' !== (string) DUALPAY_WEBHOOK_URL ? (string) DUALPAY_WEBHOOK_URL : rest_url( 'dualpay/v1/webhook' );
	}

	/** A short, stable id for this store, so two stores using one DualPay account never share an Idempotency-Key. */
	private static function site_id(): string {
		return substr( md5( home_url() ), 0, 10 );
	}

	/** The order total as a tUSD8 amount: 1 USD is charged as 1 tUSD8, with at most 6 decimal places. */
	private static function order_amount( WC_Order $order ): string {
		return wc_format_decimal( $order->get_total(), min( DualPay_Amount::MAX_DECIMALS, wc_get_price_decimals() ) );
	}

	/**
	 * A page of the DualPay dashboard. The address comes from the order's checkout link when there is one, since that is
	 * how the merchant's browser reaches DualPay, which can differ from the address WordPress uses.
	 */
	private function dashboard_url( string $path, ?WC_Order $order = null ): string {
		$base     = DualPay_API::base_url( (string) $this->get_option( 'api_base' ) );
		$checkout = $order ? (string) $order->get_meta( '_dualpay_checkout_url' ) : '';
		$parts    = '' !== $checkout ? wp_parse_url( $checkout ) : false;
		if ( is_array( $parts ) && isset( $parts['scheme'], $parts['host'] ) ) {
			$base = $parts['scheme'] . '://' . $parts['host'] . ( isset( $parts['port'] ) ? ':' . $parts['port'] : '' );
		}
		return $base . $path;
	}

	/**
	 * Creates an invoice for the order total and sends the customer to DualPay's checkout. A link that is still valid
	 * for the same amount is reused, so going back and forth does not create new invoices.
	 */
	public function process_payment( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! in_array( $order->get_currency(), self::SUPPORTED_CURRENCIES, true ) ) {
			wc_add_notice( __( 'DualPay can only take payment for orders in US dollars (USD).', 'dualpay-for-woocommerce' ), 'error' );
			return array( 'result' => 'failure' );
		}
		$amount = self::order_amount( $order );
		if ( ! DualPay_Amount::is_payable( $amount ) ) {
			wc_add_notice( __( 'DualPay can only take payment for an order total above zero.', 'dualpay-for-woocommerce' ), 'error' );
			return array( 'result' => 'failure' );
		}

		$current = $order->get_meta( '_dualpay_invoice_id' );
		if ( $current && $order->get_meta( '_dualpay_amount' ) === $amount && (int) $order->get_meta( '_dualpay_expires_at' ) > time() + 120 ) {
			return array(
				'result'   => 'success',
				'redirect' => $order->get_meta( '_dualpay_checkout_url' ),
			);
		}

		$attempt = (int) $order->get_meta( '_dualpay_attempt' ) + 1;
		$body    = array(
			'amount'      => $amount,
			/* translators: %s: order number */
			'description' => mb_substr( sprintf( __( 'Order #%s', 'dualpay-for-woocommerce' ), $order->get_order_number() ), 0, 500 ),
			'metadata'    => array(
				'source'               => 'woocommerce',
				'woocommerce_order_id' => (string) $order->get_id(),
				'order'                => mb_substr( (string) $order->get_order_number(), 0, 500 ),
				'store'                => mb_substr( home_url(), 0, 500 ),
			),
			'expires_in'  => 60 * max( 5, min( 10080, (int) $this->get_option( 'link_lifetime', 60 ) ) ),
		);
		$return = $this->get_return_url( $order );
		if ( self::is_return_url_allowed( $return ) ) {
			$body['return_url'] = $return;
		}

		try {
			$invoice = $this->api()->request( 'POST', '/v1/invoices', $body, 'woo-' . self::site_id() . '-' . $order->get_id() . '-' . $attempt );
		} catch ( DualPay_API_Error $e ) {
			wc_get_logger()->error( 'Creating a DualPay invoice for order ' . $order->get_id() . ' failed: ' . $e->getMessage(), array( 'source' => 'dualpay' ) );
			wc_add_notice( __( 'DualPay payments are not available right now. Please try again in a moment or choose another payment method.', 'dualpay-for-woocommerce' ), 'error' );
			return array( 'result' => 'failure' );
		}

		$order->update_meta_data( '_dualpay_attempt', $attempt );
		$order->update_meta_data( '_dualpay_invoice_id', $invoice['id'] );
		$order->update_meta_data( '_dualpay_amount', $amount );
		$order->update_meta_data( '_dualpay_checkout_url', $invoice['checkout_url'] );
		$order->update_meta_data( '_dualpay_expires_at', strtotime( $invoice['expires_at'] ) );
		// Every invoice the order ever had, so a payment of an earlier one is still matched to it.
		$order->add_meta_data( DualPay_Orders::INVOICE_META, $invoice['id'] );
		$order->set_transaction_id( '' );
		$order->add_order_note(
			/* translators: 1: invoice id, 2: amount */
			sprintf( __( 'DualPay invoice %1$s created for %2$s tUSD8. Waiting for the customer to pay.', 'dualpay-for-woocommerce' ), $invoice['id'], $invoice['amount'] )
		);
		$order->save();

		return array(
			'result'   => 'success',
			'redirect' => $invoice['checkout_url'],
		);
	}

	/** DualPay sends customers back to any http or https page of at most 2000 characters. */
	private static function is_return_url_allowed( string $url ): bool {
		$scheme = wp_parse_url( $url, PHP_URL_SCHEME );
		return in_array( $scheme, array( 'http', 'https' ), true ) && strlen( $url ) <= 2000;
	}

	/**
	 * Refunds through DualPay: the tUSD8 goes from the payout address back to the customer's wallet, which needs API
	 * refunds enabled once in the DualPay dashboard. DualPay cannot de-duplicate refund requests, so this sends exactly
	 * one request and never retries. The refund is submitted on-chain at once; invoice.refunded confirms it later.
	 */
	public function process_refund( $order_id, $amount = null, $reason = '' ) {
		$order   = wc_get_order( $order_id );
		$invoice = $order ? (string) $order->get_meta( '_dualpay_paid_invoice_id' ) : '';
		if ( '' === $invoice ) {
			return new WP_Error( 'dualpay_refund', __( 'This order was not paid through DualPay.', 'dualpay-for-woocommerce' ) );
		}
		$value = null === $amount ? '' : wc_format_decimal( $amount, min( DualPay_Amount::MAX_DECIMALS, wc_get_price_decimals() ) );
		if ( ! DualPay_Amount::is_payable( $value ) ) {
			return new WP_Error( 'dualpay_refund', __( 'Enter an amount to refund.', 'dualpay-for-woocommerce' ) );
		}

		// WooCommerce creates its refund record before asking the gateway, so the newest refund is this one.
		$refunds   = $order->get_refunds();
		$wc_refund = $refunds[0] ?? null;

		try {
			$refund = $this->api()->request( 'POST', '/v1/invoices/' . rawurlencode( $invoice ) . '/refund', array( 'amount' => $value ) );
		} catch ( DualPay_API_Error $e ) {
			$message = DualPay_API::refund_error_message( $e, $invoice );
			wc_get_logger()->error( 'DualPay refund for order ' . $order->get_id() . ' failed: ' . $e->error_code . ' ' . $e->getMessage(), array( 'source' => 'dualpay' ) );
			$order->add_order_note(
				sprintf(
					/* translators: 1: amount, 2: what went wrong, 3: link to the invoice in the DualPay dashboard */
					__( 'Refund of %1$s tUSD8 not sent. %2$s %3$s', 'dualpay-for-woocommerce' ),
					$value,
					esc_html( $message ),
					'<a href="' . esc_url( $this->dashboard_url( '/dashboard/invoices/' . rawurlencode( $invoice ), $order ) ) . '" target="_blank" rel="noopener">' . esc_html__( 'Open the invoice in DualPay', 'dualpay-for-woocommerce' ) . '</a>'
				)
			);
			return new WP_Error( 'dualpay_refund', $message );
		}

		if ( $wc_refund ) {
			$wc_refund->update_meta_data( DualPay_Orders::REFUND_META, (string) ( $refund['id'] ?? '' ) );
			$wc_refund->update_meta_data( DualPay_Orders::REFUND_TX_META, (string) ( $refund['tx_hash'] ?? '' ) );
			$wc_refund->save();
		}
		$order->add_order_note(
			sprintf(
				/* translators: 1: amount, 2: DualPay refund id, 3: transaction link */
				__( 'Refund of %1$s tUSD8 submitted to the customer\'s wallet (%2$s). Transaction: %3$s. This order gets another note when it is confirmed.', 'dualpay-for-woocommerce' ),
				$refund['amount'] ?? $value,
				$refund['id'] ?? '',
				DualPay_Webhook::tx_link( (string) ( $refund['tx_hash'] ?? '' ), (string) ( $refund['explorer_url'] ?? '' ) )
			)
		);
		return true;
	}

	/** Saves the settings, then checks the API key and makes sure DualPay sends webhooks to this store. */
	public function process_admin_options() {
		$saved = parent::process_admin_options();
		$this->init_settings();
		if ( '' === trim( (string) $this->get_option( 'api_key' ) ) ) {
			return $saved;
		}
		try {
			$this->connect();
			WC_Admin_Settings::add_message( __( 'Connected to DualPay. Webhooks are set up for this store.', 'dualpay-for-woocommerce' ) );
		} catch ( DualPay_API_Error $e ) {
			WC_Admin_Settings::add_error( __( 'DualPay:', 'dualpay-for-woocommerce' ) . ' ' . $e->getMessage() );
		}
		return $saved;
	}

	/**
	 * Checks the key, then registers this store's webhook URL with DualPay and keeps the signing secret it returns.
	 * Re-registers when the key, the API base URL or the webhook URL changes. Public so setup scripts can call it.
	 *
	 * @throws DualPay_API_Error When the key is refused or the endpoint cannot be added.
	 */
	public function connect(): void {
		$api = $this->api();
		try {
			$api->request( 'GET', '/v1/invoices?limit=1' );
		} catch ( DualPay_API_Error $e ) {
			if ( 401 === $e->status ) {
				throw new DualPay_API_Error( __( 'the API key was not accepted. Check that you copied all of it and that it has not been revoked.', 'dualpay-for-woocommerce' ), 401, $e->error_code );
			}
			if ( 0 === $e->status ) {
				throw new DualPay_API_Error(
					sprintf(
						/* translators: 1: the error, 2: the API base URL setting's name */
						__( '%1$s. Check the %2$s setting.', 'dualpay-for-woocommerce' ),
						$e->getMessage(),
						__( 'API base URL', 'dualpay-for-woocommerce' )
					),
					0
				);
			}
			throw $e;
		}

		$url  = self::webhook_url();
		$key  = trim( (string) $this->get_option( 'api_key' ) );
		$base = DualPay_API::base_url( (string) $this->get_option( 'api_base' ) );
		$hash = hash( 'sha256', $base . "\n" . $key );
		$hook = get_option( self::WEBHOOK_OPTION, array() );
		if ( is_array( $hook ) && ( $hook['url'] ?? '' ) === $url && ( $hook['key_hash'] ?? '' ) === $hash && ! empty( $hook['secret'] ) ) {
			return;
		}

		// Replace any endpoint already pointing here: its secret is not stored, so it cannot be verified.
		$existing = $api->request( 'GET', '/v1/webhook_endpoints' );
		foreach ( $existing['data'] ?? array() as $endpoint ) {
			if ( ( $endpoint['url'] ?? '' ) === $url ) {
				$api->request( 'DELETE', '/v1/webhook_endpoints/' . rawurlencode( $endpoint['id'] ) );
			}
		}
		try {
			$endpoint = $api->request( 'POST', '/v1/webhook_endpoints', array( 'url' => $url ) );
		} catch ( DualPay_API_Error $e ) {
			$hint = 'too_many_webhook_endpoints' === $e->error_code
				? __( 'Delete endpoints you no longer use on the Developers page of the DualPay dashboard, then save again.', 'dualpay-for-woocommerce' )
				: __( 'DualPay must be able to reach this address.', 'dualpay-for-woocommerce' );
			throw new DualPay_API_Error(
				sprintf(
					/* translators: 1: webhook URL, 2: DualPay's error, 3: what to do */
					__( 'could not set up webhooks for %1$s: %2$s. %3$s', 'dualpay-for-woocommerce' ),
					$url,
					rtrim( $e->getMessage(), '.' ),
					$hint
				),
				$e->status,
				$e->error_code
			);
		}
		update_option(
			self::WEBHOOK_OPTION,
			array(
				'id'       => $endpoint['id'],
				'url'      => $url,
				'secret'   => $endpoint['secret'],
				'key_hash' => $hash,
			),
			false
		);
	}

	public function admin_options() {
		$hook = get_option( self::WEBHOOK_OPTION, array() );
		echo '<h2>' . esc_html( $this->get_method_title() ) . '</h2>';
		echo wp_kses_post( wpautop( $this->get_method_description() ) );

		if ( ! in_array( get_woocommerce_currency(), self::SUPPORTED_CURRENCIES, true ) ) {
			echo '<div class="notice notice-warning inline"><p>' . esc_html(
				sprintf(
					/* translators: %s: the store currency */
					__( 'Your store currency is %s. DualPay is offered at checkout only when the store currency is US dollar (USD), since customers pay the order total 1:1 in tUSD8.', 'dualpay-for-woocommerce' ),
					get_woocommerce_currency()
				)
			) . '</p></div>';
		}
		if ( is_array( $hook ) && ! empty( $hook['secret'] ) && ( $hook['url'] ?? '' ) === self::webhook_url() ) {
			echo '<div class="notice notice-success inline"><p>' . esc_html(
				sprintf(
					/* translators: 1: DualPay webhook endpoint id, 2: URL */
					__( 'Connected. DualPay sends payment events (endpoint %1$s) to %2$s, and orders are marked paid when they arrive.', 'dualpay-for-woocommerce' ),
					$hook['id'],
					$hook['url']
				)
			) . '</p></div>';
		} elseif ( '' !== trim( (string) $this->get_option( 'api_key' ) ) ) {
			echo '<div class="notice notice-error inline"><p>' . esc_html__( 'Not connected: webhooks are not set up, so orders cannot be marked paid. Save the settings to try again.', 'dualpay-for-woocommerce' ) . '</p></div>';
		}

		echo '<table class="form-table">';
		$this->generate_settings_html();
		echo '</table>';
	}
}
