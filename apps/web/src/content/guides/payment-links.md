A payment link is an invoice you create in the dashboard and share yourself. You need no store and no code. Send the link in a message, show the QR code at a counter, or hand the pay URL to an AI agent.

- You receive the full amount at your payout address. DualPay takes no fee.
- Each link can be paid once.
- You choose how long the link stays open.

## Before you start

- **A DualPay account.** [Sign up](/signup) with Google or a passkey. You get a wallet to be paid in, or can use one you already have.
- Your customer needs **a wallet on the QDay Aevum testnet that holds tUSD8**. The checkout page offers to add the network to their wallet.

## Create a link

1. Open the [dashboard](/dashboard). You land on **Overview**.
2. In **Create a payment link**, enter the **amount** in tUSD8.
3. Choose **Expires after**. An unpaid link stops working when the time is up.
4. Add a **description** if you want one, such as an order number. Your customer sees it.
5. Click **Create link**.

The dashboard then shows the two ways to pay the same invoice:

| What you get | Who it is for |
| --- | --- |
| **Checkout link** | A person. It opens DualPay's checkout page. |
| **QR code** | A person on a phone. It opens the same checkout page. |
| **Pay URL** | An AI agent. It answers with an x402 payment request for the amount. |

## Share it

Copy the checkout link and send it however you talk to your customer. To take a payment in person, show the QR code and let the customer scan it.

On the checkout page the customer sees your business name, the amount and a countdown. They connect a wallet and pay with one signature, with no gas. They can also approve and pay from their own wallet in two transactions.

Your business name comes from **Account** in the dashboard. Set it before you share a link.

## See it get paid

Open **Payments** in the dashboard. The invoice moves from `pending` to `paid` once the chain confirms the payment. Open the invoice to see who paid and the transaction on the QDay explorer.

If nobody pays in time, the invoice becomes `expired`. Create a new link to try again.

## Refund a payment

Open the paid invoice under **Payments** and refund all or part of it. The refund is sent from your payout wallet and can only go back to the address that paid. Enable refunds once under **Account > Refunds** first.

## Withdraw your money

Payments are already in your payout wallet. To send tUSD8 to an exchange or another wallet, open **Account > Withdraw**, enter the address and amount, and sign once. DualPay pays the gas.

## Questions

### Can two people pay the same link?

No. An invoice settles once. A second payer is told the invoice is already paid, and nothing moves.

### Can I change the amount after creating a link?

No. DualPay signs the amount, your address and the expiry when the invoice is created, and the contract refuses an invoice whose details were changed. Create a new link instead.

### Do I need to create links by hand?

No. Your server can create them with one API call. See the [API reference](/docs#quickstart).
