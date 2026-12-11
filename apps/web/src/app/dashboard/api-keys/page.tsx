import { redirect } from "next/navigation";

/** API keys moved to the Developers page. */
export default function ApiKeysRedirect() {
  redirect("/dashboard/developers#api-keys");
}
