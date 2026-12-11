<?php
/**
 * Receives DualPay's webhooks at /wp-json/dualpay/v1/webhook and updates orders.
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || exit;

/**
 * Every request is checked against the signing secret before anything else. Events can arrive more than once, so
 * each one is handled at most once (by event id) and every handler is safe to repeat. Any answer other than 2xx
 * makes DualPay retry, up to five times over about an hour.
 */
final class DualPay_Webhook {
	/** Invoice statuses that mean the invoice was paid. */
	const PAID_STATUSES = array( 'paid', 'partially_refunded', 'refunded' );

	public static function register(): void {
		add_action(
			'rest_api_init',
			function () {
				register_rest_route(
					'dualpay/v1',
					'/webhook',
					array(
						'methods'             => 'POST',
						'callback'            => array( self::class, 'handle' ),
						// DualPay authenticates with the signature, checked in handle().
						'permission_callback' => '__return_true',
					)
				);
			}
		);
	}

	public static function handle( WP_REST_Request $request ): WP_REST_Response {
		$secret = WC_Gateway_DualPay::webhook_secret();
		if ( '' === $secret ) {
			// Not connected yet. Answer 503 so DualPay retries once the merchant saves the settings.
			return new WP_REST_Response( array( 'error' => 'DualPay is not connected on this store' ), 503 );
		}
		$raw = $request->get_body();
		if ( ! DualPay_Signature::verify( $raw, $request->get_header( 'dualpay_signature' ), $secret ) ) {
			return new WP_REST_Response( array( 'error' => 'Invalid signature' ), 400 );
		}

		$event = json_decode( $raw, true );
		if ( ! is_array( $event ) || ! isset( $event['id'], $event['type'] ) ) {
			return new WP_REST_Response( array( 'error' => 'Invalid event' ), 400 );
		}
		// The event id is in the signed body and in the DualPay-Event-Id header; retries carry the same one.
		$seen_key = 'dualpay_evt_' . md5( (string) $event['id'] );
		if ( get_transient( $seen_key ) ) {
			return new WP_REST_Response(
				array(
					'received'  => true,
					'duplicate' => true,
				),
				200
			);
		}

		$invoice = isset( $event['data']['invoice'] ) && is_array( $event['data']['invoice'] ) ? $event['data']['invoice'] : array();
		try {
			switch ( $event['type'] ) {
				case 'invoice.paid':
					$result = self::invoice_paid( $invoice );
					break;
				case 'invoice.expired':
					$result = self::invoice_expired( $invoice );
					break;
				case 'invoice.refunded':
					$result = self::invoice_refunded( $invoice );
					break;
				case 'ping':
					// The dashboard's Send test event. Nothing to apply.
					return new WP_REST_Response(
						array(
							'received' => true,
							'result'   => 'pong',
						),
						200
					);
				default:
					// DualPay may add event types; ignore the ones this version does not know.
					$result = 'ignored';
			}
		} catch ( Throwable $e ) {
			wc_get_logger()->error( 'DualPay webhook ' . $event['id'] . ' failed: ' . $e->getMessage(), array( 'source' => 'dualpay' ) );
			return new WP_REST_Response( array( 'error' => 'Could not process the event' ), 500 );
		}

		set_transient( $seen_key, 1, 3 * DAY_IN_SECONDS );
		return new WP_REST_Response(
			array(
				'received' => true,
				'result'   => $result,
			),
			200
		);
	}

	/**
	 * Marks the order paid, after checking the invoice belongs to it and the amount paid matches the order total.
	 * Also used by the order-received page with an invoice fetched from DualPay.
	 */
	public static function invoice_paid( array $invoice ): string {
		$order = DualPay_Orders::find_by_invoice( (string) ( $invoice['id'] ?? '' ) );
		if ( ! $order ) {
			return 'not this store';
		}
		if ( $order->is_paid() ) {
			return 'already paid';
		}
		$payment = $invoice['payment'] ?? null;
		if ( ! is_array( $payment ) || ! in_array( $invoice['status'] ?? '', self::PAID_STATUSES, true ) ) {
			return 'not paid';
		}

		$meta_order = (string) ( $invoice['metadata']['woocommerce_order_id'] ?? '' );
		if ( (string) $order->get_id() !== $meta_order ) {
			$order->update_status(
				'on-hold',
				sprintf(
					/* translators: 1: DualPay invoice id, 2: order id in the invoice's metadata */
					__( 'DualPay invoice %1$s was paid, but its metadata names order %2$s, not this one. Check the order before fulfilling it.', 'dualpay-for-woocommerce' ),
					$invoice['id'],
					'' === $meta_order ? '-' : $meta_order
				)
			);
			return 'order mismatch';
		}

		$total = wc_format_decimal( $order->get_total(), min( DualPay_Amount::MAX_DECIMALS, wc_get_price_decimals() ) );
		if ( ! DualPay_Amount::equals( (string) ( $invoice['amount'] ?? '' ), $total ) ) {
			$order->update_status(
				'on-hold',
				sprintf(
					/* translators: 1: amount paid, 2: order total */
					__( 'DualPay payment of %1$s tUSD8 does not match the order total of %2$s. Check the order before fulfilling it.', 'dualpay-for-woocommerce' ),
					$invoice['amount'] ?? '',
					$total
				)
			);
			return 'amount mismatch';
		}

		$tx = (string) ( $payment['tx_hash'] ?? '' );
		$order->update_meta_data( '_dualpay_paid_invoice_id', $invoice['id'] );
		$order->update_meta_data( '_dualpay_payer', (string) ( $payment['payer'] ?? '' ) );
		$order->add_order_note(
			sprintf(
				/* translators: 1: amount, 2: payer address, 3: transaction link */
				__( 'Paid with DualPay: %1$s tUSD8 from %2$s, received at the payout address. Transaction: %3$s', 'dualpay-for-woocommerce' ),
				$invoice['amount'],
				esc_html( (string) ( $payment['payer'] ?? '' ) ),
				self::tx_link( $tx, (string) ( $payment['explorer_url'] ?? '' ) )
			)
		);
		$order->payment_complete( $tx );
		return 'paid';
	}

	/** Cancels the order when its current payment link expires unpaid. Stock held for it is released. */
	private static function invoice_expired( array $invoice ): string {
		$order = DualPay_Orders::find_by_invoice( (string) ( $invoice['id'] ?? '' ) );
		if ( ! $order ) {
			return 'not this store';
		}
		// An older link expiring does not matter if the customer has a newer one.
		if ( $order->get_meta( '_dualpay_invoice_id' ) !== ( $invoice['id'] ?? '' ) || ! $order->has_status( 'pending' ) ) {
			return 'ignored';
		}
		$order->update_status( 'cancelled', __( 'The DualPay payment link expired without being paid.', 'dualpay-for-woocommerce' ) );
		return 'cancelled';
	}

	/**
	 * A refund was confirmed on-chain. A refund made from WooCommerce already has its record and gets a note; a refund
	 * made outside WooCommerce (from the DualPay invoice page) gets a record now, so WooCommerce's totals match what the
	 * customer received.
	 */
	private static function invoice_refunded( array $invoice ): string {
		$order = DualPay_Orders::find_by_invoice( (string) ( $invoice['id'] ?? '' ) );
		if ( ! $order ) {
			return 'not this store';
		}
		$refund = isset( $invoice['refund'] ) && is_array( $invoice['refund'] ) ? $invoice['refund'] : array();
		$amount = (string) ( $refund['amount'] ?? '' );
		$tx     = (string) ( $refund['tx_hash'] ?? '' );
		if ( '' === $tx || ! DualPay_Amount::is_payable( $amount ) ) {
			return 'ignored';
		}
		$link = self::tx_link( $tx, (string) ( $refund['explorer_url'] ?? '' ) );

		$wc_refund = DualPay_Orders::find_refund_by_tx( $order, $tx );
		if ( $wc_refund ) {
			if ( $wc_refund->get_meta( '_dualpay_refund_confirmed' ) ) {
				return 'already noted';
			}
			$wc_refund->update_meta_data( '_dualpay_refund_confirmed', 1 );
			$wc_refund->save();
			$order->add_order_note(
				/* translators: 1: amount, 2: transaction link */
				sprintf( __( 'Refund of %1$s tUSD8 confirmed: the customer has received it. Transaction: %2$s', 'dualpay-for-woocommerce' ), $amount, $link )
			);
			return 'noted';
		}

		$wc_refund = wc_create_refund(
			array(
				'order_id'       => $order->get_id(),
				'amount'         => $amount,
				'reason'         => __( 'Refunded through DualPay', 'dualpay-for-woocommerce' ),
				'refund_payment' => false,
				'restock_items'  => false,
			)
		);
		if ( is_wp_error( $wc_refund ) ) {
			$order->add_order_note(
				/* translators: 1: amount, 2: transaction link, 3: error */
				sprintf( __( 'Refund of %1$s tUSD8 sent through DualPay (%2$s), but WooCommerce could not record it: %3$s', 'dualpay-for-woocommerce' ), $amount, $link, $wc_refund->get_error_message() )
			);
			return 'not recorded';
		}
		$wc_refund->update_meta_data( DualPay_Orders::REFUND_TX_META, $tx );
		$wc_refund->update_meta_data( '_dualpay_refund_confirmed', 1 );
		$wc_refund->save();
		$order->add_order_note(
			/* translators: 1: amount, 2: transaction link */
			sprintf( __( 'Refund of %1$s tUSD8 sent outside WooCommerce, through DualPay. Transaction: %2$s', 'dualpay-for-woocommerce' ), $amount, $link )
		);
		return 'recorded';
	}

	/** A short link to a transaction on the block explorer, for order notes. */
	public static function tx_link( string $tx_hash, string $explorer_url ): string {
		$short = esc_html( strlen( $tx_hash ) > 12 ? substr( $tx_hash, 0, 12 ) . '…' : $tx_hash );
		if ( '' === $explorer_url ) {
			return '<code>' . $short . '</code>';
		}
		return '<a href="' . esc_url( $explorer_url ) . '" target="_blank" rel="noopener">' . $short . '</a>';
	}
}
