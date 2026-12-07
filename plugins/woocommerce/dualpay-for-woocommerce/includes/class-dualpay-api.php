<?php
/**
 * A small client for the DualPay API (see docs/API.md in the DualPay repository).
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || defined( 'DUALPAY_TESTING' ) || exit;

/** An error answer from DualPay, or a network failure (status 0). */
final class DualPay_API_Error extends Exception {
	/**
	 * @param string $message    DualPay's error message, or a description of the failure.
	 * @param int    $status     HTTP status, or 0 when DualPay could not be reached.
	 * @param string $error_code DualPay's error code, such as refund_not_authorized, or '' when there is none.
	 */
	public function __construct( string $message, public readonly int $status, public readonly string $error_code = '' ) {
		parent::__construct( $message );
	}
}

final class DualPay_API {
	/** Used when neither the setting nor the DUALPAY_API_BASE constant gives an address. */
	const DEFAULT_BASE = 'http://localhost:3000';

	public function __construct( private string $api_key, private string $base_url ) {}

	/**
	 * The API's base URL: the API base URL setting, else the DUALPAY_API_BASE constant (wp-config.php), else
	 * http://localhost:3000. http is allowed, so a store in Docker can reach a DualPay server on the same computer.
	 */
	public static function base_url( string $setting = '' ): string {
		$base = trim( $setting );
		if ( '' === $base && defined( 'DUALPAY_API_BASE' ) ) {
			$base = trim( (string) DUALPAY_API_BASE );
		}
		return rtrim( '' === $base ? self::DEFAULT_BASE : $base, '/' );
	}

	/**
	 * Sends a request and returns the decoded JSON. A GET, or a request with an Idempotency-Key, is retried once after
	 * a second on a network error or a 5xx, so it still runs only once. Anything else (refunds included, which DualPay
	 * cannot de-duplicate) is sent exactly once.
	 *
	 * @throws DualPay_API_Error When DualPay answers with an error or cannot be reached.
	 */
	public function request( string $method, string $path, ?array $body = null, ?string $idempotency_key = null ): array {
		$args = array(
			'method'  => $method,
			'timeout' => 20,
			'headers' => array(
				'Authorization' => 'Bearer ' . $this->api_key,
				'Accept'        => 'application/json',
				'User-Agent'    => 'DualPay-WooCommerce/' . DUALPAY_WC_VERSION . '; ' . home_url(),
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( empty( $body ) ? new stdClass() : $body );
		}
		if ( null !== $idempotency_key ) {
			$args['headers']['Idempotency-Key'] = $idempotency_key;
		}

		$attempts = null === $idempotency_key && 'GET' !== $method ? 1 : 2;
		for ( $i = 1; ; $i++ ) {
			try {
				return $this->send( $path, $args );
			} catch ( DualPay_API_Error $e ) {
				$retryable = 0 === $e->status || $e->status >= 500;
				if ( ! $retryable || $i >= $attempts ) {
					throw $e;
				}
				sleep( 1 );
			}
		}
	}

	private function send( string $path, array $args ): array {
		$res = wp_remote_request( $this->base_url . $path, $args );
		if ( is_wp_error( $res ) ) {
			/* translators: %s: the network error */
			throw new DualPay_API_Error( sprintf( __( 'Could not reach DualPay: %s', 'dualpay-for-woocommerce' ), $res->get_error_message() ), 0 );
		}
		$status = (int) wp_remote_retrieve_response_code( $res );
		$json   = json_decode( wp_remote_retrieve_body( $res ), true );
		if ( $status < 200 || $status >= 300 ) {
			throw self::error_from_response( $status, $json );
		}
		return is_array( $json ) ? $json : array();
	}

	/** DualPay's errors are {"error": {"code": "...", "message": "..."}}. Anything else gets a generic message. */
	public static function error_from_response( int $status, $json ): DualPay_API_Error {
		$error   = is_array( $json ) && isset( $json['error'] ) && is_array( $json['error'] ) ? $json['error'] : array();
		$code    = isset( $error['code'] ) && is_string( $error['code'] ) ? $error['code'] : '';
		$message = isset( $error['message'] ) && is_string( $error['message'] ) && '' !== $error['message']
			? $error['message']
			/* translators: %d: HTTP status code */
			: sprintf( __( 'DualPay answered HTTP %d', 'dualpay-for-woocommerce' ), $status );
		return new DualPay_API_Error( $message, $status, $code );
	}

	/**
	 * What the merchant should do about a failed refund, for the order screen and its notes.
	 *
	 * @param DualPay_API_Error $e          The error from POST /v1/invoices/:id/refund.
	 * @param string            $invoice_id The DualPay invoice (inv_...).
	 */
	public static function refund_error_message( DualPay_API_Error $e, string $invoice_id ): string {
		switch ( $e->error_code ) {
			case 'refund_not_authorized':
				return sprintf(
					/* translators: %s: DualPay invoice id */
					__( 'DualPay could not refund: API refunds are not enabled for your payout address, or their allowance is used up. Open invoice %s in the DualPay dashboard, connect your payout address, enter an allowance under API refunds and click Enable API refunds, then refund again. You can also refund from that invoice page with your own wallet.', 'dualpay-for-woocommerce' ),
					$invoice_id
				);
			case 'insufficient_merchant_balance':
				return __( 'DualPay could not refund: your payout address does not hold enough tUSD8. Add tUSD8 to it, then refund again.', 'dualpay-for-woocommerce' );
			case 'invoice_not_refundable':
				return __( 'DualPay could not refund: only a paid or partly refunded invoice can be refunded. This one may already be fully refunded.', 'dualpay-for-woocommerce' );
			case 'refund_rejected':
				return sprintf(
					/* translators: %s: DualPay's error message */
					__( 'DualPay could not refund: the refund contract would reject it, for example because an earlier refund is still confirming. Wait a minute, then refund again. DualPay said: %s', 'dualpay-for-woocommerce' ),
					$e->getMessage()
				);
		}
		if ( 0 === $e->status || $e->status >= 500 ) {
			return sprintf(
				/* translators: 1: the error, 2: DualPay invoice id */
				__( 'DualPay did not confirm the refund (%1$s). It may still have been sent. Check invoice %2$s in the DualPay dashboard before refunding again.', 'dualpay-for-woocommerce' ),
				$e->getMessage(),
				$invoice_id
			);
		}
		/* translators: %s: DualPay's error message */
		return sprintf( __( 'DualPay could not refund: %s', 'dualpay-for-woocommerce' ), $e->getMessage() );
	}
}
