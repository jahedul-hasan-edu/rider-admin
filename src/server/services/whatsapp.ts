import "server-only";

// Meta WhatsApp Cloud API: one HTTPS call per message, no SDK.
// Used by the notification outbox (services/notify.ts) and the sign-in code hook (api/webhooks/auth/send-sms).

type Env = Record<string, string | undefined>;

export type WhatsAppMessage =
  | { kind: "text"; to: string; text: string }
  | { kind: "template"; to: string; name: string; language: string; components: unknown[] };

export function whatsappConfigured(env: Env): boolean {
  return Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

/** Builds the request body. Phone numbers are stored as +8801…; the API wants digits only. */
export function whatsappPayload(m: WhatsAppMessage) {
  const to = m.to.replace(/[^0-9]/g, "");
  return m.kind === "text"
    ? { messaging_product: "whatsapp", to, type: "text", text: { body: m.text.slice(0, 4096) } }
    : { messaging_product: "whatsapp", to, type: "template", template: { name: m.name, language: { code: m.language }, components: m.components } };
}

/**
 * The approved AUTHENTICATION template for sign-in codes. Meta requires the code twice: in the body and
 * in the copy-code button.
 */
export function otpTemplateMessage(to: string, code: string, env: Env): WhatsAppMessage {
  return {
    kind: "template",
    to,
    name: env.WHATSAPP_OTP_TEMPLATE_NAME ?? "",
    language: env.WHATSAPP_OTP_TEMPLATE_LANGUAGE ?? env.WHATSAPP_TEMPLATE_LANGUAGE ?? "en",
    components: [
      { type: "body", parameters: [{ type: "text", text: code }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
    ],
  };
}

export async function sendWhatsApp(m: WhatsAppMessage, env: Env, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!whatsappConfigured(env)) throw new Error("WhatsApp is not configured");
  const version = env.WHATSAPP_API_VERSION ?? "v21.0";
  const res = await fetchImpl(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(whatsappPayload(m)),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    // Meta explains the failure in error.message (e.g. template not approved, number not on WhatsApp).
    const detail = await res.json().then((j: { error?: { message?: string } }) => j.error?.message).catch(() => undefined);
    throw new Error(`WhatsApp responded ${res.status}${detail ? `: ${detail}` : ""}`);
  }
}
