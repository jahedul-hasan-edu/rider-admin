import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { apiRoute, orNull, rpcOrThrow } from "@/server/http/handler";

const placeSchema = z.strictObject({
  kind: z.enum(["home", "office", "other"]),
  name: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().max(200).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  driver_note: z.string().trim().max(300).optional(),
  suggest_mornings: z.boolean().default(false),
});

// GET /api/v1/me/places — saved places, oldest first.
export const GET = apiRoute({ roles: ["passenger"], rateLimit: "read" }, async ({ auth, requestId }) => {
  const data = await rpcOrThrow(auth.supabase.schema("api").rpc("list_saved_places"));
  return ok(data, requestId);
});

// POST /api/v1/me/places — save a place. Home and office replace the existing one.
export const POST = apiRoute({ roles: ["passenger"], rateLimit: "write", idempotent: true }, async ({ auth, requestId, body }) => {
  const input = body(placeSchema);
  const data = await rpcOrThrow(
    auth.supabase.schema("api").rpc("save_place", {
      p_kind: input.kind,
      p_name: orNull(input.name),
      p_label: input.label,
      p_subtitle: orNull(input.subtitle),
      p_lat: input.lat,
      p_lng: input.lng,
      p_driver_note: orNull(input.driver_note),
      p_suggest_mornings: input.suggest_mornings,
    }),
  );
  return ok(data, requestId, { status: 201 });
});
