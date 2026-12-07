<?php
/**
 * Decimal amount helpers. DualPay sends amounts as decimal strings ("25.00", "0.5"); WooCommerce stores "25.00".
 *
 * @package DualPay
 */

defined( 'ABSPATH' ) || defined( 'DUALPAY_TESTING' ) || exit;

final class DualPay_Amount {
	/** tUSD8 has 6 decimals, so DualPay accepts at most 6 decimal places. */
	const MAX_DECIMALS = 6;

	/** "025.500" becomes "25.5", "25.00" becomes "25", "0.0" becomes "0". Returns null for anything that is not a plain decimal. */
	public static function normalize( string $amount ): ?string {
		$amount = trim( $amount );
		if ( ! preg_match( '/^(\d+)(?:\.(\d+))?$/', $amount, $m ) ) {
			return null;
		}
		$whole    = ltrim( $m[1], '0' );
		$fraction = rtrim( $m[2] ?? '', '0' );
		$whole    = '' === $whole ? '0' : $whole;
		return '' === $fraction ? $whole : $whole . '.' . $fraction;
	}

	/** True when both are the same decimal amount, whatever their formatting. */
	public static function equals( string $a, string $b ): bool {
		$na = self::normalize( $a );
		return null !== $na && self::normalize( $b ) === $na;
	}

	/** True when DualPay can take this as an amount: a plain decimal above zero with at most 6 decimal places. */
	public static function is_payable( string $amount ): bool {
		$n = self::normalize( $amount );
		if ( null === $n || '0' === $n ) {
			return false;
		}
		$dot = strpos( $n, '.' );
		return false === $dot || strlen( $n ) - $dot - 1 <= self::MAX_DECIMALS;
	}
}
