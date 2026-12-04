<?php
defined( 'ABSPATH' ) || exit;

/**
 * Thin client for the DualPay REST API.
 */
class DualPay_API {

	/** @var string */
	private $base_url;

	/** @var string */
	private $api_key;

	public function __construct( $base_url, $api_key ) {
		$this->base_url = untrailingslashit( trim( (string) $base_url ) );
		$this->api_key  = trim( (string) $api_key );
	}

	/**
	 * @param array  $params          Invoice fields (amount, description, metadata, return_url, expires_in).
	 * @param string $idempotency_key Makes a retried request return the same invoice.
	 * @return array|WP_Error
	 */
	public function create_invoice( array $params, $idempotency_key ) {
		return $this->request( 'POST', '/v1/invoices', $params, array( 'Idempotency-Key' => $idempotency_key ) );
	}

	/** @return array|WP_Error */
	public function get_invoice( $invoice_id ) {
		return $this->request( 'GET', '/v1/invoices/' . rawurlencode( $invoice_id ) );
	}

	/**
	 * @param string      $invoice_id
	 * @param string|null $amount Decimal amount, or null to refund everything.
	 * @return array|WP_Error
	 */
	public function refund_invoice( $invoice_id, $amount = null ) {
		$body = null === $amount ? new stdClass() : array( 'amount' => $amount );
		return $this->request( 'POST', '/v1/invoices/' . rawurlencode( $invoice_id ) . '/refund', $body );
	}

	/** @return array|WP_Error Decoded JSON, or WP_Error carrying the API's error message. */
	private function request( $method, $path, $body = null, array $headers = array() ) {
		if ( '' === $this->base_url || '' === $this->api_key ) {
			return new WP_Error( 'dualpay_not_configured', __( 'DualPay is not configured: set the API base URL and API key.', 'dualpay' ) );
		}
		$args = array(
			'method'  => $method,
			'timeout' => 20,
			'headers' => array_merge(
				array(
					'Authorization' => 'Bearer ' . $this->api_key,
					'Accept'        => 'application/json',
					'User-Agent'    => 'DualPay-WooCommerce/' . DUALPAY_WC_VERSION,
				),
				$headers
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}

		$response = wp_remote_request( $this->base_url . $path, $args );
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$status = wp_remote_retrieve_response_code( $response );
		$data   = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( $status < 200 || $status >= 300 ) {
			$message = isset( $data['error']['message'] ) ? $data['error']['message'] : sprintf( 'HTTP %d', $status );
			$code    = isset( $data['error']['code'] ) ? $data['error']['code'] : 'http_error';
			return new WP_Error( 'dualpay_' . $code, $message, array( 'status' => $status ) );
		}
		if ( ! is_array( $data ) ) {
			return new WP_Error( 'dualpay_bad_response', __( 'DualPay returned an unreadable response.', 'dualpay' ) );
		}
		return $data;
	}
}
