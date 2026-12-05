import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { apiRoute, rpcOrThrow } from "@/server/http/handler";

// GET /api/v1/me/notification-preferences — which message categories the person wants. Safety is always on.
export const GET = apiRoute({ roles: ["passenger", "driver"], rateLimit: "read" }, async ({ auth, requestId }) => {
  const data = await rpcOrThrow(auth.supabase.schema("api").rpc("get_notification_preferences"));
  return ok(data, requestId);
});

// PUT /api/v1/me/notification-preferences — replace the whole set.
export const PUT = apiRoute({ roles: ["passenger", "driver"], rateLimit: "write" }, async ({ auth, requestId, body }) => {
  const input = body(z.strictObject({ ride: z.boolean(), support: z.boolean(), offers: z.boolean() }));
  const data = await rpcOrThrow(
    auth.supabase.schema("api").rpc("set_notification_preferences", { p_ride: input.ride, p_support: input.support, p_offers: input.offers }),
  );
  return ok(data, requestId);
});
