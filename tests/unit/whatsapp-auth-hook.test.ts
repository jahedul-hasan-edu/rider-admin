import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { signHookPayload, verifyHookSignature } = await import("@/server/services/auth-hook");
const { otpTemplateMessage, sendWhatsApp, whatsappPayload } = await import("@/server/services/whatsapp");

const SECRET = `v1,whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
const NOW = 1_800_000_000;
const BODY = JSON.stringify({ user: { id: "u1", phone: "8801711000001" }, sms: { otp: "123456" } });

function headers(body = BODY, ts = NOW, secret = SECRET) {
  return { id: "msg_1", timestamp: String(ts), signature: `v1,${signHookPayload(secret, "msg_1", String(ts), body)}` };
}

describe("verifyHookSignature", () => {
  it("accepts a correctly signed request", () => {
    expect(verifyHookSignature(SECRET, headers(), BODY, NOW)).toBe(true);
  });
  it("accepts when one of several signatures matches", () => {
    const h = headers();
    expect(verifyHookSignature(SECRET, { ...h, signature: `v1,bogus ${h.signature}` }, BODY, NOW)).toBe(true);
  });
  it("rejects a changed body, wrong secret, missing headers and old timestamps", () => {
    expect(verifyHookSignature(SECRET, headers(), BODY.replace("123456", "999999"), NOW)).toBe(false);
    const other = `v1,whsec_${Buffer.from("another-secret-another-secret!!").toString("base64")}`;
    expect(verifyHookSignature(SECRET, headers(BODY, NOW, other), BODY, NOW)).toBe(false);
    expect(verifyHookSignature(SECRET, { ...headers(), signature: null }, BODY, NOW)).toBe(false);
    expect(verifyHookSignature("", headers(), BODY, NOW)).toBe(false);
    expect(verifyHookSignature(SECRET, headers(BODY, NOW - 600), BODY, NOW)).toBe(false);
  });
});

describe("WhatsApp payloads", () => {
  it("sends digits only and wraps text", () => {
    expect(whatsappPayload({ kind: "text", to: "+880 1711-000001", text: "hi" })).toEqual({
      messaging_product: "whatsapp",
      to: "8801711000001",
      type: "text",
      text: { body: "hi" },
    });
  });
  it("puts the sign-in code in the body and the copy-code button", () => {
    const p = whatsappPayload(otpTemplateMessage("+8801711000001", "123456", { WHATSAPP_OTP_TEMPLATE_NAME: "rider_code" })) as {
      template: { name: string; language: { code: string }; components: { type: string; parameters: { text: string }[] }[] };
    };
    expect(p.template.name).toBe("rider_code");
    expect(p.template.language.code).toBe("en");
    expect(p.template.components.map((c) => [c.type, c.parameters[0]?.text])).toEqual([
      ["body", "123456"],
      ["button", "123456"],
    ]);
  });
});

describe("sendWhatsApp", () => {
  const env = { WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "12345" };
  it("posts to the phone number's messages endpoint with the bearer token", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    await sendWhatsApp({ kind: "text", to: "+8801711000001", text: "hi" }, env, fetchImpl as unknown as typeof fetch);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/12345/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });
  it("reports Meta's error message", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: { message: "Template name does not exist" } }, { status: 400 }));
    await expect(sendWhatsApp({ kind: "text", to: "+880", text: "x" }, env, fetchImpl as unknown as typeof fetch)).rejects.toThrow(
      "WhatsApp responded 400: Template name does not exist",
    );
  });
  it("refuses when not configured", async () => {
    await expect(sendWhatsApp({ kind: "text", to: "+880", text: "x" }, {})).rejects.toThrow("not configured");
  });
});
