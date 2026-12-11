"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { InvoiceTable } from "@/components/dashboard/InvoiceTable";
import { useOverview } from "@/components/dashboard/overview";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Invoice } from "@/lib/types";

interface InvoicePage {
  data: Invoice[];
  has_more: boolean;
}

const FILTERS = [
  { status: "", label: "All" },
  { status: "paid", label: "Paid" },
  { status: "pending", label: "Pending" },
  { status: "expired", label: "Expired" },
  { status: "partially_refunded", label: "Partly refunded" },
  { status: "refunded", label: "Refunded" },
];
const PAGE = 25;

export default function PaymentsPage() {
  const [status, setStatus] = useState("");
  const overview = useOverview();
  // The pages refresh on a timer, so a payment that lands shows up without a reload.
  const query = useInfiniteQuery({
    queryKey: ["invoices", "list", status],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      api<InvoicePage>(`/v1/invoices?limit=${PAGE}${status ? `&status=${status}` : ""}${pageParam ? `&starting_after=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.has_more ? last.data[last.data.length - 1]?.id : undefined),
    refetchInterval: 5000,
  });
  const invoices = query.data?.pages.flatMap((p) => p.data);
  const counts = overview.data?.counts;

  return (
    <>
      <PageHeader
        title="Payments"
        body="Every invoice you have created, newest first. Open one to see its links, its transaction and to refund it."
        action={
          <Link href="/dashboard#new-link" className="btn">
            New payment link
          </Link>
        }
      />
      <Panel
        title="Invoices"
        body={counts && `${counts.invoices} in total: ${counts.paid} paid, ${counts.pending} pending, ${counts.expired} expired`}
        flush
      >
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
          {FILTERS.map((f) => (
            <button
              key={f.status}
              type="button"
              aria-pressed={status === f.status}
              onClick={() => setStatus(f.status)}
              className={`rounded-full px-3 py-1 text-sm transition-colors max-lg:py-2.5 ${
                status === f.status ? "bg-ink font-medium text-white" : "text-slate-600 hover:bg-canvas hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {query.error ? (
          <div className="p-5">
            <Notice tone="bad">{errorMessage(query.error)}</Notice>
          </div>
        ) : (
          <InvoiceTable invoices={invoices} empty={status ? "No invoices with this status." : "No invoices yet. Create a payment link from the overview."} />
        )}
        {query.hasNextPage && (
          <div className="border-t border-line p-4 text-center">
            <button className="btn-secondary" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
              {query.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </Panel>
    </>
  );
}
