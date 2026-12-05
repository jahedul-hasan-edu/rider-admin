import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { apiRoute, rpcOrThrow } from "@/server/http/handler";

// GET /api/v1/me/contacts — trusted contacts (up to 5).
export const GET = apiRoute({ roles: ["passenger"], rateLimit: "read" }, async ({ auth, requestId }) => {
  const data = await rpcOrThrow(auth.supabase.schema("api").rpc("list_trusted_contacts"));
  return ok(data, requestId);
});

// POST /api/v1/me/contacts — add a trusted contact; the same number again updates the name.
export const POST = apiRoute({ roles: ["passenger"], rateLimit: "write", idempotent: true }, async ({ auth, requestId, body }) => {
  const input = body(z.strictObject({ name: z.string().trim().min(1).max(80), phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/) }));
  const data = await rpcOrThrow(auth.supabase.schema("api").rpc("add_trusted_contact", { p_name: input.name, p_phone: input.phone }));
  return ok(data, requestId, { status: 201 });
});
