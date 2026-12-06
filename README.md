# Rider Admin

Backend (`/api/v1` for the mobile apps) and admin panel. Next.js 16 + Supabase.

## Setup

Requires Node 22+, pnpm 12 (`corepack enable`) and Docker Desktop. On Windows, Docker needs WSL 2: run `wsl --install --no-distribution` as admin, then reboot.

```bash
pnpm install
pnpm db:start        # local Supabase + all migrations
```

Copy `.env.example` to `.env.local` and fill it as described under Configure.

## Run

Open http://localhost:3000. Demo accounts (password `Abcd@001`): `admin@yopmail.com`, `rider@yopmail.com`, `customer@yopmail.com`.

**Variables from `.env.local`** (local development):

```bash
pnpm dev
```

**Variables from `.env`** (production, or any environment that uses a `.env` file):

```bash
pnpm build
pnpm start:env        # for development with .env instead: pnpm dev:env
```

Both files use the same variable names (see Configure). Before the first production start, apply the migrations: `pnpm exec supabase link --project-ref <ref>`, then `pnpm exec supabase db push`.

## Configure

**Required — local** (`.env.local`)

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | From `pnpm exec supabase status` |
| `APP_BASE_URL` | `http://localhost:3000` |
| `NEXT_PUBLIC_APP_ENV` | `local` |

**Required — production** (`.env`)

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API |
| `SUPABASE_SECRET_KEY` | Same page. Server only; never prefix with `NEXT_PUBLIC_` |
| `APP_BASE_URL` | The public URL of this backend |
| `NEXT_PUBLIC_APP_ENV` | `production` |
| `INTERNAL_JOBS_SECRET` | Random string of 32+ characters. Needed to run the scheduled jobs |

**Optional**

| Variable | Purpose |
|---|---|
| `ROUTING_PROVIDER`, `ROUTING_API_KEY` | `haversine` (default), `barikoi` or `google`. Google also enables place search |
| `NOTIFY_EMAIL_PROVIDER`, `RESEND_API_KEY`, `NOTIFY_FROM` | Email: `log` (default), `resend` or `mailpit` |
| `NOTIFY_PHONE_PROVIDER`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` | WhatsApp messages: `log` (default) or `whatsapp` |
| `WHATSAPP_OTP_TEMPLATE_NAME`, `SEND_SMS_HOOK_SECRET` | Phone sign-in codes on WhatsApp (Supabase Send SMS hook) |
| `NOTIFY_PUSH_PROVIDER`, `PUSH_WEBHOOK_URL`, `PUSH_WEBHOOK_TOKEN` | Push: `log` (default) or `webhook` |
| `SEED_DEMO_USERS`, `SEED_DEMO_DATA`, `DEMO_PASSWORD` | Demo accounts and sample data. Off in production |

**Hosted Supabase, once** (Dashboard)
1. Authentication: sign-ups off, email provider on, TOTP MFA on.
2. Authentication → Hooks → Custom Access Token: `private.custom_access_token_hook`.
3. API → Exposed schemas: `public` and `api` only.
4. Optional, for phone sign-in: turn on the Phone provider, and add a Send SMS hook (HTTPS) at `<APP_BASE_URL>/api/webhooks/auth/send-sms`.
