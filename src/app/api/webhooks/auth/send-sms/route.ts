import { z } from "zod";
import { log } from "@/server/log";
import { verifyHookSignature } from "@/server/services/auth-hook";
import { otpTemplateMessage, sendWhatsApp, whatsappConfigured } from "@/server/services/whatsapp";

// POST /api/webhooks/auth/send-sms — Supabase Auth "Send SMS" hook. Supabase generates the sign-in code and calls
// this instead of an SMS provider; we deliver the code on WhatsApp with the approved authentication template.
// Configure in Supabase: Authentication → Hooks → Send SMS → HTTPS, this URL, and the generated secret
// (SEND_SMS_HOOK_SECRET). Locally it is wired in supabase/config.toml.

const payloadSchema = z.object({
  user: z.object({ id: z.string(), phone: z.string().min(8) }),
  sms: z.object({ otp: z.string().regex(/^[0-9]{4,10}$/) }),
});

function hookError(status: number, message: string) {
  // Supabase shows `message` to the caller of signInWithOtp, so keep it short and free of internals.
  return Response.json({ error: { http_code: status, message } }, { status });
}

export async function POST(request: Request) {
  const env = process.env;
  const secret = env.SEND_SMS_HOOK_SECRET ?? "";
  const body = await request.text();
  const ok = verifyHookSignature(
    secret,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    body,
  );
  if (!ok) {
    log.warn({ configured: Boolean(secret) }, "send-sms hook: bad or missing signature");
    return hookError(401, "Unauthorized");
  }

  let payload: z.infer<typeof payloadSchema>;
  try {
    payload = payloadSchema.parse(JSON.parse(body));
  } catch {
    return hookError(400, "Invalid hook payload");
  }
  const { user, sms } = payload;

  if ((env.NOTIFY_PHONE_PROVIDER ?? "log") !== "whatsapp") {
    // Local development only: print the code so you can sign in without WhatsApp. Never anywhere else.
    if (env.NEXT_PUBLIC_APP_ENV === "local") log.info({ user: user.id, code: sms.otp }, "sign-in code (log provider, local only)");
    else log.warn({ user: user.id }, "send-sms hook: NOTIFY_PHONE_PROVIDER is not whatsapp; code not delivered");
    return Response.json({});
  }
  if (!whatsappConfigured(env) || !env.WHATSAPP_OTP_TEMPLATE_NAME) {
    log.error("send-sms hook: WhatsApp access token, phone number id or WHATSAPP_OTP_TEMPLATE_NAME missing");
    return hookError(500, "Could not send the code. Try email instead.");
  }
  try {
    await sendWhatsApp(otpTemplateMessage(user.phone, sms.otp, env), env);
  } catch (err) {
    log.warn({ user: user.id, err: err instanceof Error ? err.message : String(err) }, "send-sms hook: WhatsApp send failed");
    return hookError(502, "Could not send the code on WhatsApp. Check the number or try email.");
  }
  return Response.json({});
}
