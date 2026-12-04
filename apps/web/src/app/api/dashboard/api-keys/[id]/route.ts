import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import { createApiKey, keyView, requireSession, ROTATION_GRACE_MS } from "@/server/auth";
import { ApiError, readJson, route } from "@/server/http";

type Ctx = { params: Promise<{ id: string }> };

async function expireKey(merchantId: string, id: string, at: Date) {
  const [row] = await db
    .update(schema.apiKeys)
    .set({ expiresAt: at })
    .where(and(eq(schema.apiKeys.id, id), eq(schema.apiKeys.merchantId, merchantId)))
    .returning();
  if (!row) throw new ApiError(404, "not_found", "No such API key");
  return row;
}

/** DELETE — revoke immediately. */
export const DELETE = route(async (_request: Request, ctx: Ctx) => {
  const merchant = await requireSession();
  return Response.json(keyView(await expireKey(merchant.id, (await ctx.params).id, new Date())));
});

/**
 * POST — rotate: issues a replacement key. The old key keeps working for 24 hours so
 * integrations can be switched over, or stops at once with { "immediate": true } (handy in tests).
 */
export const POST = route(async (request: Request, ctx: Ctx) => {
  const merchant = await requireSession();
  const { immediate } = z.object({ immediate: z.boolean().default(false) }).parse(await readJson(request));
  const old = await expireKey(
    merchant.id,
    (await ctx.params).id,
    new Date(Date.now() + (immediate ? 0 : ROTATION_GRACE_MS)),
  );
  const { key, row } = await createApiKey(merchant.id, old.label);
  return Response.json({ ...keyView(row), key, replaces: keyView(old) }, { status: 201 });
});
