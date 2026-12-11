"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { GettingStarted } from "@/components/dashboard/GettingStarted";
import { InvoiceTable } from "@/components/dashboard/InvoiceTable";
import { OverviewStats } from "@/components/dashboard/OverviewStats";
import { useOverview } from "@/components/dashboard/overview";
import { PaymentLinkForm } from "@/components/dashboard/PaymentLinkForm";
import { PageHeader, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import type { Invoice } from "@/lib/types";
import { useMe } from "./layout";

export default function OverviewPage() {
  const me = useMe();
  const overview = useOverview();
  const recent = useQuery({
    queryKey: ["invoices", "recent"],
    queryFn: () => api<{ data: Invoice[] }>("/v1/invoices?limit=6"),
    refetchInterval: 5000,
  });

  return (
    <>
      <PageHeader title={me.name} body="What came in, what is still open, and a quick way to ask for a payment." />
      <OverviewStats overview={overview.data} />
      {overview.data && <GettingStarted overview={overview.data} />}
      <PaymentLinkForm />
      <Panel
        title="Recent invoices"
        flush
        action={
          <Link href="/dashboard/payments" className="tap text-sm font-medium underline decoration-signal-400 decoration-2 underline-offset-2">
            See all
          </Link>
        }
      >
        <InvoiceTable invoices={recent.data?.data} empty="No invoices yet. Create a payment link above, or use POST /v1/invoices." />
      </Panel>
    </>
  );
}
