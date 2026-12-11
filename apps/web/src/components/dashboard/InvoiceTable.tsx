"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { relativeTime, shorten, Skeleton, StatusBadge } from "@/components/ui";
import type { Invoice } from "@/lib/types";

/** Invoices as rows: what it was for, how much, where it stands. Each row opens the invoice. */
export function InvoiceTable({ invoices, empty }: { invoices: Invoice[] | undefined; empty: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th className="th">Invoice</th>
            <th className="th text-right">Amount</th>
            <th className="th hidden sm:table-cell">Status</th>
            <th className="th hidden md:table-cell lg:hidden xl:table-cell">Payer</th>
            <th className="th hidden sm:table-cell">Created</th>
          </tr>
        </thead>
        <tbody>
          {invoices === undefined &&
            [0, 1, 2].map((i) => (
              <tr key={i}>
                <td className="td" colSpan={5}>
                  <Skeleton className="h-5 w-full" />
                </td>
              </tr>
            ))}
          {invoices?.map((inv) => (
            <tr key={inv.id} className="transition-colors hover:bg-canvas">
              {/* On phones the cell takes the width the amount leaves, and long text truncates. */}
              <td className="td w-full max-w-0 sm:w-auto sm:max-w-72">
                <Link href={`/dashboard/invoices/${inv.id}`} className="group -my-3 block py-3">
                  <span className="block truncate font-medium group-hover:underline">{inv.description || "No description"}</span>
                  <span className="block truncate font-mono text-xs text-muted">{inv.id}</span>
                </Link>
              </td>
              <td className="td text-right whitespace-nowrap tabular-nums">
                <span className="font-medium">{inv.amount}</span> <span className="text-xs text-muted">{inv.currency}</span>
                {inv.refunded_amount !== "0.00" && <span className="block text-xs text-muted">refunded {inv.refunded_amount}</span>}
                {/* Phones have no status column: the badge sits under the amount. */}
                <span className="mt-1 block sm:hidden">
                  <StatusBadge status={inv.status} />
                </span>
              </td>
              <td className="td hidden sm:table-cell">
                <StatusBadge status={inv.status} />
              </td>
              <td className="td hidden font-mono text-xs text-muted md:table-cell lg:hidden xl:table-cell">{inv.payment?.payer ? shorten(inv.payment.payer) : "—"}</td>
              <td className="td hidden whitespace-nowrap text-muted sm:table-cell" title={new Date(inv.created_at).toLocaleString()}>
                {relativeTime(inv.created_at)}
              </td>
            </tr>
          ))}
          {invoices?.length === 0 && (
            <tr>
              <td className="td py-10 text-center text-muted" colSpan={5}>
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
