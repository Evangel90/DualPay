import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {PayLink} from './PayLink.jsx';

export default function extension() {
  render(<PayLink orderId={shopify.orderConfirmation.value?.order?.id} />, document.body);
}
