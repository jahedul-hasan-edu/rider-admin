import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { fromZodError } from "@/server/http/errors";
import { apiRoute, orNull, rpcOrThrow } from "@/server/http/handler";

const listQuery = z.object({ cursor: z.string().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });

// GET /api/v1/driver/trips — finished trips (completed and cancelled), newest first, keyset pagination.
export const GET = apiRoute({ roles: ["driver"], rateLimit: "read" }, async ({ auth, requestId, request }) => {
  const query = listQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) throw fromZodError(query.error);
  const data = (await rpcOrThrow(
    auth.supabase.schema("api").rpc("driver_trips", { p_limit: query.data.limit, p_cursor: orNull(query.data.cursor) }),
  )) as { rows: unknown[]; next_cursor: string | null };
  return ok(data.rows, requestId, { nextCursor: data.next_cursor });
});
