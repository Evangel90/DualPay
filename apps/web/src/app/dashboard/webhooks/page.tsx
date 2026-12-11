import { redirect } from "next/navigation";

/** Webhooks moved to the Developers page. */
export default function WebhooksRedirect() {
  redirect("/dashboard/developers#webhooks");
}
