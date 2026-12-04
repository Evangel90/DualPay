/* DualPay for the WooCommerce block checkout. Plain script: uses the globals WooCommerce exposes. */
( function () {
	const { registerPaymentMethod } = window.wc.wcBlocksRegistry;
	const { getSetting } = window.wc.wcSettings;
	const { createElement } = window.wp.element;
	const { decodeEntities } = window.wp.htmlEntities;

	const settings = getSetting( 'dualpay_data', {} );
	const title = decodeEntities( settings.title || 'Pay with tUSD8 (DualPay)' );
	const Description = () => createElement( 'div', null, decodeEntities( settings.description || '' ) );

	registerPaymentMethod( {
		name: 'dualpay',
		label: createElement( 'span', null, title ),
		ariaLabel: title,
		content: createElement( Description ),
		edit: createElement( Description ),
		// The server only lists this method when the gateway is enabled and the currency is USD.
		canMakePayment: () => true,
		supports: { features: settings.supports || [ 'products' ] },
	} );
} )();
