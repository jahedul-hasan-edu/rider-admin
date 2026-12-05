import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { apiRoute, rpcOrThrow } from "@/server/http/handler";

// POST /api/v1/me/consent — record which terms and privacy version the person accepted, and when.
export const POST = apiRoute({ roles: ["user", "passenger", "driver"], rateLimit: "write", idempotent: true }, async ({ auth, requestId, body }) => {
  const input = body(z.strictObject({ terms_version: z.string().trim().min(1).max(40) }));
  const data = await rpcOrThrow(auth.supabase.schema("api").rpc("record_consent", { p_terms_version: input.terms_version }));
  return ok(data, requestId);
});
