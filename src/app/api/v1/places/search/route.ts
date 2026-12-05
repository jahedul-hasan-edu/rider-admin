import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { fromZodError } from "@/server/http/errors";
import { apiRoute } from "@/server/http/handler";
import { searchPlaces } from "@/server/services/places";

const query = z.object({
  q: z.string().trim().min(2).max(100),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

// GET /api/v1/places/search?q=&lat=&lng= — address search. source "none" means no provider is set up.
export const GET = apiRoute({ roles: ["passenger"], rateLimit: "quote" }, async ({ requestId, request }) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) throw fromZodError(parsed.error);
  const { q, lat, lng } = parsed.data;
  const data = await searchPlaces(q, lat !== undefined && lng !== undefined ? { lat, lng } : null);
  return ok(data, requestId);
});
