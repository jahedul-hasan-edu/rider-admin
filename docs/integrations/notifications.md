# Email, SMS and push

Messages (staff invitations, SOS alerts, ticket updates, ride events) are written to a queue in the database first, so
nothing is lost if a provider is down. The scheduler ([scheduler.md](scheduler.md)) delivers them. The default provider for
every channel is `log`, which only writes a line to the server log; that is what staging uses until you set these.

## Email: Resend (built)

1. Create an account at resend.com, add and verify your sending domain (DNS records: SPF, DKIM).
2. Create an API key with "sending access".
3. Set:

```
NOTIFY_EMAIL_PROVIDER=resend
RESEND_API_KEY=re_...
NOTIFY_FROM=Rider Admin <no-reply@your-domain>
```

To use another email service, the adapter is one small function (`sendEmail` in `src/server/services/notify.ts`): tell us which.
Supabase Auth's own emails (password reset, invitations) are separate: configure custom SMTP in the Supabase dashboard
(Authentication → SMTP) with the same Resend credentials so those come from your domain too.

## Phone messages: WhatsApp (built)

Messages to a phone number (the outbox channel `sms`) are sent on WhatsApp with Meta's WhatsApp Cloud API. There is no SMS gateway.

```
NOTIFY_PHONE_PROVIDER=whatsapp
WHATSAPP_ACCESS_TOKEN=...          # System User permanent token with whatsapp_business_messaging
WHATSAPP_PHONE_NUMBER_ID=...       # WhatsApp Manager → API Setup
WHATSAPP_TEMPLATE_NAME=rider_alert # approved template, body: "{{1}}: {{2}}"
WHATSAPP_TEMPLATE_LANGUAGE=en
```

Setup: create a Meta Business app, add the WhatsApp product, register a business phone number, and create and get approval for a
Utility template whose body has two variables. Meta only accepts free-form text to someone who wrote to the business
in the last 24 hours. So production needs the template; leave `WHATSAPP_TEMPLATE_NAME` empty only to test with your own number.

Phone numbers are stored in international format (`+8801...`); the adapter drops the `+` as the API expects.

## Phone sign-in codes: WhatsApp (built)

Supabase Auth makes the code and calls our **Send SMS hook** (`POST /api/webhooks/auth/send-sms`) in place of an SMS provider.
The hook checks Supabase's signature, then sends the code with an approved WhatsApp **Authentication** template.

```
NOTIFY_PHONE_PROVIDER=whatsapp           # same switch as phone notifications
WHATSAPP_ACCESS_TOKEN=... / WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_OTP_TEMPLATE_NAME=rider_code    # category AUTHENTICATION, with the "Copy code" button
WHATSAPP_OTP_TEMPLATE_LANGUAGE=en
SEND_SMS_HOOK_SECRET=v1,whsec_...        # shown by Supabase when you create the hook
```

**Hosted setup:**
1. Turn on Authentication → Providers → **Phone**. No SMS provider is needed.
2. Go to Authentication → Hooks → **Send SMS** → HTTPS, and set the URL to `<APP_BASE_URL>/api/webhooks/auth/send-sms`. Generate a secret and put it in `SEND_SMS_HOOK_SECRET`.
3. Set `EXPO_PUBLIC_PHONE_SIGN_IN=true` in both apps.

**Local setup:** this is wired in `supabase/config.toml`. The secret lives in `supabase/.env` and `.env.local`, and the two must match. With
`NOTIFY_PHONE_PROVIDER=log`, the code is printed in the server log (`"sign-in code"`) so you can sign in without
WhatsApp. That only happens when `NEXT_PUBLIC_APP_ENV=local`.

**Who can use it:** sign-ups are still off, so only accounts that already have that phone number get a code. New numbers get
`signup_disabled` (gap B1).

## Push: webhook relay (built), FCM/APNs direct (not built)

Push needs the mobile apps, which are out of scope here. The backend already stores device tokens
(`PUT /api/v1/me/devices`) and queues push messages. Delivery is a webhook so the platform-specific part stays outside this app:

```
NOTIFY_PUSH_PROVIDER=webhook
PUSH_WEBHOOK_URL=https://your-relay.example/send
PUSH_WEBHOOK_TOKEN=...
```

The relay receives `POST { tokens: string[], title, body, link }` with `Authorization: Bearer <token>` and must answer
`2xx` when the message is accepted. Anything else is retried with back-off. A relay can be a 30-line function on any host
that calls Firebase Cloud Messaging (HTTP v1) with a service-account key. When the mobile apps exist we can replace the relay
with a direct FCM adapter inside `sendPush`; that needs the Firebase project and its service-account JSON, and for iOS an
APNs key uploaded to Firebase.

## Checking it

1. Set the provider variables on the server and restart.
2. Invite a staff member to your own address (Admins → Invite): the email should arrive within a minute of the next
   scheduler call.
3. Settings → Delivery shows sent and failed counts, and the last failure reasons.
4. A message that fails five times is marked failed and stays visible there; it is never silently dropped.
