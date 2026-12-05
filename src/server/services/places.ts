import "server-only";
import { serverEnv } from "@/server/env";
import { log } from "@/server/log";

export type PlaceResult = { title: string; subtitle: string | null; lat: number; lng: number };
export type PlacesAnswer = { source: "google" | "none"; results: PlaceResult[] };

const NONE: PlacesAnswer = { source: "none", results: [] };

function googleKey(): string | null {
  const env = serverEnv();
  return env.ROUTING_PROVIDER === "google" && env.ROUTING_API_KEY ? env.ROUTING_API_KEY : null;
}

type GooglePlace = { displayName?: { text?: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } };

function toResults(places: GooglePlace[] | undefined): PlaceResult[] {
  return (places ?? [])
    .filter((p) => p.location)
    .slice(0, 8)
    .map((p) => ({
      title: p.displayName?.text ?? p.formattedAddress ?? "",
      subtitle: p.formattedAddress ?? null,
      lat: p.location!.latitude,
      lng: p.location!.longitude,
    }));
}

async function googleCall(url: string, key: string, body: unknown): Promise<GooglePlace[] | undefined> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4_000),
  });
  if (!res.ok) throw new Error(`places ${res.status}`);
  return ((await res.json()) as { places?: GooglePlace[] }).places;
}

/** Text search biased to Bangladesh and to `near` when given. Without a provider configured, returns no results. */
export async function searchPlaces(q: string, near: { lat: number; lng: number } | null): Promise<PlacesAnswer> {
  const key = googleKey();
  if (!key) return NONE;
  try {
    const places = await googleCall("https://places.googleapis.com/v1/places:searchText", key, {
      textQuery: q,
      regionCode: "BD",
      pageSize: 8,
      ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 30_000 } } } : {}),
    });
    return { source: "google", results: toResults(places) };
  } catch (err) {
    log.warn({ err }, "place search failed");
    return NONE;
  }
}

/** Nearest named places to a point. */
export async function reversePlace(at: { lat: number; lng: number }): Promise<PlacesAnswer> {
  const key = googleKey();
  if (!key) return NONE;
  try {
    const places = await googleCall("https://places.googleapis.com/v1/places:searchNearby", key, {
      maxResultCount: 5,
      rankPreference: "DISTANCE",
      locationRestriction: { circle: { center: { latitude: at.lat, longitude: at.lng }, radius: 100 } },
    });
    return { source: "google", results: toResults(places) };
  } catch (err) {
    log.warn({ err }, "reverse place lookup failed");
    return NONE;
  }
}
