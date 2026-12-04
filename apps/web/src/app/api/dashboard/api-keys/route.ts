import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { createApiKey, keyView, requireSession } from "@/server/auth";
import { readJson, route } from "@/server/http";

export const GET = route(async () => {
  const merchant = await requireSession();
  const rows = await db
    .select()
    .from(schema.apiKeys)
    .where(eq(schema.apiKeys.merchantId, merchant.id))
    .orderBy(desc(schema.apiKeys.createdAt));
  return Response.json({ data: rows.map(keyView) });
});

/** Creates a key. The plaintext `key` is returned here and never again. */
export const POST = route(async (request: Request) => {
  const merchant = await requireSession();
  const { label } = z.object({ label: z.string().trim().max(60).default("") }).parse(await readJson(request));
  const { key, row } = await createApiKey(merchant.id, label);
  return Response.json({ ...keyView(row), key }, { status: 201 });
});
