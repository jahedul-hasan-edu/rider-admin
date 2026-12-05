import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { AppError } from "@/server/http/errors";
import { apiRoute, rpcOrThrow } from "@/server/http/handler";
import { serverEnv } from "@/server/env";

// POST /api/v1/trips/{id}/share — a live tracking link for an active trip. Valid 6 hours or until the trip ends;
// a new call replaces the previous link.
export const POST = apiRoute({ roles: ["passenger"], rateLimit: "write", idempotent: true }, async ({ auth, requestId, params }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw new AppError("NOT_FOUND");
  const data = (await rpcOrThrow(auth.supabase.schema("api").rpc("create_trip_share", { p_trip_id: id.data }))) as {
    trip_id: string;
    token: string;
  };
  const url = new URL(`/api/v1/share/${data.token}`, serverEnv().APP_BASE_URL).toString();
  return ok({ trip_id: data.trip_id, url }, requestId, { status: 201 });
});
