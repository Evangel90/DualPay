import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Response of GET /api/dashboard/overview. Amounts are decimal strings in tUSD8. */
export interface Overview {
  currency: string;
  received: string;
  refunded: string;
  net: string;
  pending_amount: string;
  counts: { invoices: number; paid: number; pending: number; expired: number; refunded: number };
  active_api_keys: number;
  webhook_url_set: boolean;
}

export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: () => api<Overview>("/api/dashboard/overview"), refetchInterval: 5000 });
