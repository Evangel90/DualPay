<?php
/**
 * Unit tests for the parts of the plugin that do not need WordPress.
 *
 * Run with PHP 8.1 or newer, in the plugins/woocommerce folder:
 *   docker run --rm -v "$PWD/dualpay-for-woocommerce:/plugin:ro" -w /plugin php:8.2-cli php tests/run.php
 */

define( 'DUALPAY_TESTING', true );
require __DIR__ . '/../includes/class-dualpay-signature.php';
require __DIR__ . '/../includes/class-dualpay-amount.php';
require __DIR__ . '/../includes/class-dualpay-api.php';

// The one WordPress function the tested code calls.
function __( string $text, string $domain = 'default' ): string {
	return $text;
}

$failures = 0;
$count    = 0;
function check( string $name, bool $ok ): void {
	global $failures, $count;
	++$count;
	if ( ! $ok ) {
		++$failures;
	}
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . PHP_EOL;
}

// Signatures: the same construction DualPay's server uses (HMAC-SHA256 of "t.body").
$secret = 'whsec_test';
$body   = '{"id":"evt_1","type":"invoice.paid","created":1796637852,"data":{"invoice":{"id":"inv_1"}}}';
$t      = 1796637852;
$header = 't=' . $t . ',v1=' . hash_hmac( 'sha256', $t . '.' . $body, $secret );

check( 'accepts a valid signature', DualPay_Signature::verify( $body, $header, $secret, $t ) );
check( 'accepts within 5 minutes', DualPay_Signature::verify( $body, $header, $secret, $t + 300 ) );
check( 'rejects an old timestamp', ! DualPay_Signature::verify( $body, $header, $secret, $t + 301 ) );
check( 'rejects a future timestamp', ! DualPay_Signature::verify( $body, $header, $secret, $t - 301 ) );
check( 'rejects a changed body', ! DualPay_Signature::verify( $body . ' ', $header, $secret, $t ) );
check( 'rejects the wrong secret', ! DualPay_Signature::verify( $body, $header, 'whsec_other', $t ) );
check( 'rejects a missing header', ! DualPay_Signature::verify( $body, null, $secret, $t ) );
check( 'rejects garbage', ! DualPay_Signature::verify( $body, 'nonsense', $secret, $t ) );
check( 'rejects an empty secret', ! DualPay_Signature::verify( $body, $header, '', $t ) );
check( 'rejects a non-numeric timestamp', ! DualPay_Signature::verify( $body, 't=abc,v1=00', $secret, $t ) );
check( 'accepts spaces after commas', DualPay_Signature::verify( $body, str_replace( ',', ', ', $header ), $secret, $t ) );

// The ping event the dashboard sends is signed the same way.
$ping = '{"id":"evt_2","type":"ping","created":1796637852,"data":{"message":"Test event from DualPay"}}';
check( 'accepts a signed ping', DualPay_Signature::verify( $ping, 't=' . $t . ',v1=' . hash_hmac( 'sha256', $t . '.' . $ping, $secret ), $secret, $t ) );

// Amounts.
check( 'normalizes trailing zeros', '25' === DualPay_Amount::normalize( '25.00' ) );
check( 'normalizes leading zeros', '25.5' === DualPay_Amount::normalize( '025.50' ) );
check( 'keeps zero', '0' === DualPay_Amount::normalize( '0.000' ) );
check( 'rejects negatives', null === DualPay_Amount::normalize( '-1' ) );
check( 'rejects exponents', null === DualPay_Amount::normalize( '1e3' ) );
check( 'compares formatted amounts', DualPay_Amount::equals( '25.00', '25' ) );
check( 'compares 6 decimals', DualPay_Amount::equals( '0.000001', '0.000001000' ) );
check( 'tells amounts apart', ! DualPay_Amount::equals( '25.01', '25' ) );
check( 'payable: 4.50', DualPay_Amount::is_payable( '4.50' ) );
check( 'payable: 6 decimals', DualPay_Amount::is_payable( '0.000001' ) );
check( 'payable: trailing zeros past 6 decimals', DualPay_Amount::is_payable( '1.50000000' ) );
check( 'not payable: 7 decimals', ! DualPay_Amount::is_payable( '0.0000001' ) );
check( 'not payable: zero', ! DualPay_Amount::is_payable( '0.00' ) );
check( 'not payable: empty', ! DualPay_Amount::is_payable( '' ) );

// API base URL: the setting, else DUALPAY_API_BASE, else http://localhost:3000.
check( 'base URL defaults to localhost', 'http://localhost:3000' === DualPay_API::base_url() );
check( 'base URL setting wins, without a trailing slash', 'http://host.docker.internal:3000' === DualPay_API::base_url( ' http://host.docker.internal:3000/ ' ) );
define( 'DUALPAY_API_BASE', 'https://pay.example.com/' );
check( 'base URL falls back to DUALPAY_API_BASE', 'https://pay.example.com' === DualPay_API::base_url( '' ) );
check( 'base URL setting beats DUALPAY_API_BASE', 'http://localhost:3001' === DualPay_API::base_url( 'http://localhost:3001' ) );

// Errors: {"error": {"code", "message"}}.
$e = DualPay_API::error_from_response( 409, array( 'error' => array( 'code' => 'refund_not_authorized', 'message' => 'API refunds are not enabled' ) ) );
check( 'reads the error code', 'refund_not_authorized' === $e->error_code );
check( 'reads the error message', 'API refunds are not enabled' === $e->getMessage() );
check( 'keeps the status', 409 === $e->status );
$e = DualPay_API::error_from_response( 502, null );
check( 'unreadable error: generic message', 'DualPay answered HTTP 502' === $e->getMessage() && '' === $e->error_code );
$e = DualPay_API::error_from_response( 400, array( 'error' => 'a string' ) );
check( 'string error: generic message', 'DualPay answered HTTP 400' === $e->getMessage() );

// Refund errors become instructions for the merchant.
$inv = 'inv_c84ace72c2ec3c695f6bda72';
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'x', 409, 'refund_not_authorized' ), $inv );
check( 'refund_not_authorized: says to enable API refunds', str_contains( $msg, 'Enable API refunds' ) && str_contains( $msg, $inv ) );
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'x', 409, 'insufficient_merchant_balance' ), $inv );
check( 'insufficient_merchant_balance: says to add tUSD8', str_contains( $msg, 'does not hold enough tUSD8' ) );
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'x', 409, 'invoice_not_refundable' ), $inv );
check( 'invoice_not_refundable: explains', str_contains( $msg, 'only a paid or partly refunded invoice' ) );
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'earlier refund pending', 409, 'refund_rejected' ), $inv );
check( 'refund_rejected: says to wait and shows the reason', str_contains( $msg, 'Wait a minute' ) && str_contains( $msg, 'earlier refund pending' ) );
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'timed out', 0 ), $inv );
check( 'network error: warns it may have been sent', str_contains( $msg, 'may still have been sent' ) && str_contains( $msg, $inv ) );
$msg = DualPay_API::refund_error_message( new DualPay_API_Error( 'amount must be between 0 and 4.50', 400, 'invalid_request' ), $inv );
check( 'other errors: shows the message', str_contains( $msg, 'amount must be between 0 and 4.50' ) );

echo PHP_EOL . ( $count - $failures ) . " of $count passed" . PHP_EOL;
exit( $failures ? 1 : 0 );
