<?php
/**
 * Finding orders and refunds from DualPay ids, and the customer's view of an unpaid order.
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || exit;

final class DualPay_Orders {
	/** On orders: one row per DualPay invoice the order had. */
	const INVOICE_META = '_dualpay_invoice';
	/** On WooCommerce refunds: the DualPay refund (rf_...) it was submitted as. */
	const REFUND_META = '_dualpay_refund_id';
	/** On WooCommerce refunds: the refund transaction, which invoice.refunded reports when it confirms. */
	const REFUND_TX_META = '_dualpay_refund_tx';

	public static function register(): void {
		// The legacy (posts) order store needs custom query vars mapped to meta queries; the HPOS store reads meta_query.
		add_filter(
			'woocommerce_order_data_store_cpt_get_orders_query',
			function ( $query, $vars ) {
				if ( ! empty( $vars['dualpay_invoice'] ) ) {
					$query['meta_query'][] = array(
						'key'   => self::INVOICE_META,
						'value' => $vars['dualpay_invoice'],
					);
				}
				return $query;
			},
			10,
			2
		);
		add_action( 'woocommerce_thankyou_dualpay', array( self::class, 'thankyou' ) );
	}

	/** The order an invoice was created for, or null if it was not created by this store. */
	public static function find_by_invoice( string $invoice_id ): ?WC_Order {
		if ( '' === $invoice_id ) {
			return null;
		}
		$orders = wc_get_orders(
			array(
				'limit'           => 1,
				'type'            => 'shop_order',
				'dualpay_invoice' => $invoice_id,
				'meta_query'      => array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
					array(
						'key'   => self::INVOICE_META,
						'value' => $invoice_id,
					),
				),
			)
		);
		return $orders[0] ?? null;
	}

	/** The WooCommerce refund recorded for a DualPay refund transaction, if any. */
	public static function find_refund_by_tx( WC_Order $order, string $tx_hash ): ?WC_Order_Refund {
		if ( '' === $tx_hash ) {
			return null;
		}
		foreach ( $order->get_refunds() as $refund ) {
			if ( 0 === strcasecmp( (string) $refund->get_meta( self::REFUND_TX_META ), $tx_hash ) ) {
				return $refund;
			}
		}
		return null;
	}

	/**
	 * The customer returns here from DualPay's checkout, usually a few seconds before the webhook arrives. The order is
	 * only marked paid by DualPay itself: the signed webhook, or this page asking DualPay for the invoice (in case
	 * webhooks cannot reach the store). Until then the page says the payment is being confirmed and reloads itself.
	 */
	public static function thankyou( $order_id ): void {
		$order = wc_get_order( $order_id );
		if ( ! $order || $order->is_paid() || ! $order->has_status( 'pending' ) ) {
			return;
		}

		$invoice_id = (string) $order->get_meta( '_dualpay_invoice_id' );
		$gateways   = WC()->payment_gateways() ? WC()->payment_gateways()->payment_gateways() : array();
		if ( '' !== $invoice_id && isset( $gateways['dualpay'] ) ) {
			try {
				$invoice = $gateways['dualpay']->api()->request( 'GET', '/v1/invoices/' . rawurlencode( $invoice_id ) );
				if ( in_array( $invoice['status'] ?? '', array( 'paid', 'partially_refunded', 'refunded' ), true ) ) {
					DualPay_Webhook::invoice_paid( $invoice );
					$order = wc_get_order( $order_id );
					if ( ! $order->has_status( 'pending' ) ) {
						return;
					}
				}
			} catch ( DualPay_API_Error $e ) {
				// The webhook will still arrive; keep waiting for it.
				unset( $e );
			}
		}

		echo '<div class="woocommerce-info dualpay-confirming" role="status">'
			. esc_html__( 'If you have paid, your payment is being confirmed on QDay Aevum. This usually takes a few seconds, and this page updates by itself.', 'dualpay-for-woocommerce' )
			. '</div>';
		// Reload every 5 seconds for up to 2 minutes.
		?>
		<script>
			(function () {
				var key = "dualpay-reloads-<?php echo (int) $order->get_id(); ?>";
				var n = 0;
				try { n = Number(sessionStorage.getItem(key) || 0); sessionStorage.setItem(key, String(n + 1)); } catch (e) {}
				if (n < 24) setTimeout(function () { location.reload(); }, 5000);
			})();
		</script>
		<?php
	}
}
