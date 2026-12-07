"use client";

import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { MeProvider, useMe as useMeContext, type Me as MeContextValue } from "@/components/dashboard/me";

export type Me = MeContextValue;
/** The signed-in merchant. Only valid inside the dashboard. */
export const useMe = useMeContext;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <DashboardShell>{children}</DashboardShell>
    </MeProvider>
  );
}
