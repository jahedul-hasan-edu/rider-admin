import { z } from "zod";
import { ok } from "@/server/http/envelope";
import { fromZodError } from "@/server/http/errors";
import { apiRoute } from "@/server/http/handler";
import { reversePlace } from "@/server/services/places";

const query = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

// GET /api/v1/places/reverse?lat=&lng= — named places at a point. source "none" means no provider is set up.
export const GET = apiRoute({ roles: ["passenger"], rateLimit: "quote" }, async ({ requestId, request }) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) throw fromZodError(parsed.error);
  const data = await reversePlace(parsed.data);
  return ok(data, requestId);
});
