<?php
defined( 'ABSPATH' ) || exit;

/**
 * Receives DualPay webhooks at /wp-json/dualpay/v1/webhook.
 *
 * Every request must carry `DualPay-Signature: t=<unix>,v1=<hex>` where v1 is
 * HMAC-SHA256( "<t>.<raw body>", webhook secret ). Unsigned or stale requests are rejected.
 */
class DualPay_Webhook {

	const TOLERANCE_SECONDS = 300;

	public static function init() {
		add_action(
			'rest_api_init',
			function () {
				register_rest_route(
					'dualpay/v1',
					'/webhook',
					array(
						'methods'             => 'POST',
						'callback'            => array( __CLASS__, 'handle' ),
						// Authenticated by the HMAC signature, not by a WordPress user.
						'permission_callback' => '__return_true',
					)
				);
			}
		);
	}

	public static function verify( $raw_body, $header, $secret ) {
		if ( '' === (string) $secret || ! is_string( $header ) ) {
			return false;
		}
		$parts = array();
		foreach ( explode( ',', $header ) as $pair ) {
			$kv = explode( '=', $pair, 2 );
			if ( 2 === count( $kv ) ) {
				$parts[ trim( $kv[0] ) ] = trim( $kv[1] );
			}
		}
		if ( empty( $parts['t'] ) || empty( $parts['v1'] ) || ! ctype_digit( $parts['t'] ) ) {
			return false;
		}
		if ( abs( time() - (int) $parts['t'] ) > self::TOLERANCE_SECONDS ) {
			return false;
		}
		$expected = hash_hmac( 'sha256', $parts['t'] . '.' . $raw_body, $secret );
		return hash_equals( $expected, $parts['v1'] );
	}

	public static function handle( WP_REST_Request $request ) {
		$gateways = WC()->payment_gateways()->payment_gateways();
		$gateway  = isset( $gateways['dualpay'] ) ? $gateways['dualpay'] : null;
		if ( ! $gateway ) {
			return new WP_REST_Response( array( 'error' => 'gateway unavailable' ), 503 );
		}

		$raw = $request->get_body();
		if ( ! self::verify( $raw, $request->get_header( 'dualpay_signature' ), $gateway->get_option( 'webhook_secret' ) ) ) {
			return new WP_REST_Response( array( 'error' => 'invalid signature' ), 401 );
		}

		$event   = json_decode( $raw, true );
		// The dashboard's "Send test event" button: signed like any other event, nothing to apply.
		if ( isset( $event['type'] ) && 'ping' === $event['type'] ) {
			return new WP_REST_Response( array( 'result' => 'pong' ), 200 );
		}
		$invoice = isset( $event['data']['invoice'] ) ? $event['data']['invoice'] : null;
		if ( ! is_array( $invoice ) || empty( $invoice['id'] ) ) {
			return new WP_REST_Response( array( 'error' => 'malformed event' ), 400 );
		}

		$order_id = isset( $invoice['metadata']['order_id'] ) ? absint( $invoice['metadata']['order_id'] ) : 0;
		$order    = $order_id ? wc_get_order( $order_id ) : false;
		// Acknowledge events for orders we do not know, so DualPay stops retrying them.
		if ( ! $order || $order->get_order_key() !== ( isset( $invoice['metadata']['order_key'] ) ? $invoice['metadata']['order_key'] : '' ) ) {
			return new WP_REST_Response( array( 'received' => true, 'matched' => false ), 200 );
		}

		WC_Gateway_DualPay::apply_invoice( $order, $invoice );
		return new WP_REST_Response( array( 'received' => true, 'matched' => true ), 200 );
	}
}
