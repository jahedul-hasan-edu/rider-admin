import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Verifies Supabase Auth HTTP hooks, which are signed with the Standard Webhooks scheme:
// signature = base64(HMAC-SHA256(secret, `${webhook-id}.${webhook-timestamp}.${body}`)), sent as "v1,<sig>" (space-separated
// when there are several). The secret is configured as "v1,whsec_<base64>".

const TOLERANCE_S = 5 * 60;

function secretBytes(secret: string): Buffer {
  const raw = secret.replace(/^v1,/, "").replace(/^whsec_/, "");
  return Buffer.from(raw, "base64");
}

export function signHookPayload(secret: string, id: string, timestamp: string, body: string): string {
  return createHmac("sha256", secretBytes(secret)).update(`${id}.${timestamp}.${body}`).digest("base64");
}

export function verifyHookSignature(
  secret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowS: number = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > TOLERANCE_S) return false;
  const expected = Buffer.from(signHookPayload(secret, id, timestamp, body));
  return signature.split(" ").some((part) => {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) return false;
    const given = Buffer.from(sig);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
