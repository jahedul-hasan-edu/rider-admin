import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin-client";

export type SharedTrip = {
  status: string;
  destination_label: string | null;
  driver_first_name: string;
  vehicle: { registration_number: string; make: string | null; model: string | null; color: string | null };
  location: { lat: number; lng: number; updated_at: string } | null;
};

/**
 * Public view of a shared trip, or null when the token is unknown, expired or the trip has ended.
 * Uses the secret key because api.get_shared_trip is granted to service_role only; it returns no
 * passenger data and only the driver's first name.
 */
export async function getSharedTrip(token: string): Promise<SharedTrip | null> {
  const { data } = await createSupabaseAdminClient("trip.share_view").schema("api").rpc("get_shared_trip", { p_token: token });
  return (data as SharedTrip | null) ?? null;
}
