import '@shopify/ui-extensions/preact';
import {useEffect, useState} from 'preact/hooks';

/**
 * Asks the DualPay app for the order's pay link and renders it. Renders nothing for
 * orders that were not placed with the DualPay manual payment method.
 */
export function PayLink({orderId}) {
  const [link, setLink] = useState(null);
  const appUrl = shopify.settings.value?.app_url;

  useEffect(() => {
    if (!orderId || !appUrl) return;
    let cancelled = false;
    let attempts = 0;
    // The invoice is created from the orders/create webhook, so it can lag the page by a few seconds.
    const load = async () => {
      attempts += 1;
      try {
        const token = await shopify.sessionToken.get();
        const res = await fetch(
          `${String(appUrl).replace(/\/$/, '')}/api/pay-link?order_id=${encodeURIComponent(orderId)}`,
          {headers: {Authorization: `Bearer ${token}`}},
        );
        const data = await res.json();
        if (cancelled) return;
        if (data.found) return setLink(data);
      } catch (err) {
        console.error('DualPay pay link lookup failed', err);
      }
      if (!cancelled && attempts < 6) setTimeout(load, 2500);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [orderId, appUrl]);

  if (!link) return null;
  if (link.paid) return <s-banner tone="success">Paid in tUSD8. Thank you!</s-banner>;
  return (
    <s-banner heading="Complete your payment in tUSD8">
      <s-stack gap="base">
        <s-text>Your order is reserved. Pay with your wallet on QDay Aevum to confirm it.</s-text>
        <s-button href={link.checkout_url} target="_blank">Pay with tUSD8</s-button>
      </s-stack>
    </s-banner>
  );
}
