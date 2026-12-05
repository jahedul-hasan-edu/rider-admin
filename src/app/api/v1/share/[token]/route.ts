import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env.public";
import type { Database } from "@/types/database";

type SharedTrip = {
  status: string;
  destination_label: string | null;
  driver_first_name: string;
  vehicle: { registration_number: string; make: string | null; model: string | null; color: string | null };
  location: { lat: number; lng: number; updated_at: string } | null;
};

const STATUS_TEXT: Record<string, string> = {
  driver_assigned: "Driver is on the way to pick up",
  driver_arriving: "Driver is arriving at pickup",
  arrived: "Driver has arrived at pickup",
  in_progress: "On the way to the destination",
};

const esc = (s: string | null | undefined) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function page(body: string, refresh: boolean) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${refresh ? '<meta http-equiv="refresh" content="15">' : ""}<meta name="robots" content="noindex"><title>Shared trip</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:24px 16px;background:#fff;color:#111}main{max-width:480px;margin:auto}
h1{font-size:20px}p{margin:8px 0}.muted{color:#666;font-size:14px}a{color:#0a58ca}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.muted{color:#aaa}a{color:#6ea8fe}}</style></head>
<body><main>${body}</main></body></html>`;
}

// GET /api/v1/share/{token} — public, read-only tracking page for a trip the passenger shared. Refreshes every 15 s.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data } = await supabase.schema("api").rpc("get_shared_trip", { p_token: token });
  const trip = data as SharedTrip | null;
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if (!trip) {
    return new Response(page("<h1>This link has ended</h1><p>The trip is over or the link has expired.</p>", false), { status: 404, headers });
  }
  const v = trip.vehicle;
  const loc = trip.location;
  const body = `<h1>${esc(STATUS_TEXT[trip.status] ?? trip.status)}</h1>
<p>Driver: ${esc(trip.driver_first_name)}</p>
<p>Vehicle: ${esc([v.color, v.make, v.model].filter(Boolean).join(" "))} · ${esc(v.registration_number)}</p>
${trip.destination_label ? `<p>Going to: ${esc(trip.destination_label)}</p>` : ""}
${loc ? `<p><a href="https://www.openstreetmap.org/?mlat=${loc.lat}&amp;mlon=${loc.lng}#map=16/${loc.lat}/${loc.lng}" rel="noopener noreferrer" target="_blank">See the car on a map</a></p>
<p class="muted">Location updated ${esc(new Date(loc.updated_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka" }))}</p>` : ""}
<p class="muted">This page refreshes every 15 seconds.</p>`;
  return new Response(page(body, true), { status: 200, headers });
}
