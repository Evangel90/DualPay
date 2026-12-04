import type { InvoiceJson } from "@/server/invoices";

/** Invoice as returned by the REST API. Type-only import: no server code reaches the browser. */
export type Invoice = InvoiceJson;
/** Invoice as returned to the public checkout page (no merchant metadata). */
export type PublicInvoice = Omit<InvoiceJson, "metadata">;
