import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>DualPay for Shopify</h1>
        <p className={styles.text}>
          Checkout for humans and AI agents. Customers pay orders in tUSD8 on
          the QDay Aevum testnet.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>The full order total</strong>. You receive the order total
            in tUSD8, with no platform fees.
          </li>
          <li>
            <strong>No custody</strong>. Payments go straight to your payout
            address. DualPay never holds them.
          </li>
          <li>
            <strong>Paid only on chain</strong>. Orders are marked paid from a
            signed DualPay webhook, never from a browser redirect.
          </li>
        </ul>
      </div>
    </div>
  );
}
