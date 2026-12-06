# Rider Admin

Backend (`/api/v1` REST API for the mobile apps) and admin panel. Next.js 16 + Supabase.
Spec: [docs/spec](docs/spec/README.md) · Outside services: [docs/integrations](docs/integrations/README.md).

## Requirements

- Node 22+
- pnpm 12 (version pinned in `package.json`). Run `corepack enable`, or prefix commands with `npx pnpm@12.16.1`.
- Docker Desktop, for the local database. On Windows it needs WSL 2: run `wsl --install --no-distribution` as admin, then reboot.

## Run locally

```bash
pnpm install
pnpm db:start                  # local Supabase + all migrations
pnpm with-local next dev       # http://localhost:3000, using the local stack (ignores .env.local)
```

On first start the app creates the demo accounts. Set `SEED_DEMO_DATA=true` to also fill every feature with sample data, once.

| Account | Role |
|---|---|
| `admin@yopmail.com` | Super admin |
| `rider@yopmail.com` | Approved driver |
| `customer@yopmail.com` | Passenger |

The password for all three is `Abcd@001`; change it with `DEMO_PASSWORD`. Emails land in Mailpit at http://127.0.0.1:54324.

To point the mobile apps at this server, use `http://10.0.2.2:3000/api/v1` from an Android emulator, or your PC's LAN IP from a phone.

**If something goes wrong**
- `supabase start` fails with `429 Too Many Requests`: run `pnpm exec supabase start -x vector`.
- `schema "api" does not exist`: a half-created database. Run `pnpm db:reset`.
- Containers stay in "Created": Docker can't start containers. Check WSL 2, then restart Docker Desktop.

## Configuration

Copy `.env.example` to `.env.local` to run against a hosted Supabase project with `pnpm dev`.

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | Supabase → Project Settings → API |
| `SUPABASE_SECRET_KEY` | yes | Server only. Never prefix it with `NEXT_PUBLIC_` |
| `APP_BASE_URL` | yes | The public URL. Trip-share links are built from it |
| `NEXT_PUBLIC_APP_ENV` | yes | `local`, `staging` or `production`. Demo accounts are off in production |
| `ROUTING_PROVIDER`, `ROUTING_API_KEY` | no | `haversine` (default), `barikoi` or `google`. With `google`, place search also works |
| `NOTIFY_*`, `RESEND_*`, `WHATSAPP_*`, `PUSH_*` | no | Email, WhatsApp and push providers. The default `log` sends nothing. See [notifications.md](docs/integrations/notifications.md) |
| `WHATSAPP_OTP_TEMPLATE_NAME`, `SEND_SMS_HOOK_SECRET` | no | Phone sign-in codes on WhatsApp through the Supabase Send SMS hook. Locally the code is printed in the server log |
| `INTERNAL_JOBS_SECRET` | no | Bearer secret for `POST /api/internal/jobs/*` (notifications, retention) |
| `SEED_DEMO_USERS`, `SEED_DEMO_DATA`, `DEMO_PASSWORD` | no | Demo accounts and sample data (staging only) |

## Hosted Supabase (once per environment)

1. Apply the migrations: `pnpm exec supabase link --project-ref <ref>`, then `pnpm exec supabase db push`.
2. Authentication settings:
   - Sign-ups off, email provider on.
   - Passwords at least 12 characters, with leaked-password protection.
   - TOTP MFA on.
   - JWT expiry 900 s, with refresh-token rotation.
3. Authentication → Hooks → Custom Access Token: `private.custom_access_token_hook`.
4. Email templates: use `supabase/templates/invite.html` and `recovery.html`. Set the Site URL, and add `<app>/auth/confirm` to the redirect URLs.
5. API → Exposed schemas: `public` and `api` only.
6. Put the variables above in the host's secret store.
7. Sign in as `admin@yopmail.com` (you must change the password). Invite a real super admin, then suspend the yopmail account.

## Scripts

| Script | Purpose |
|---|---|
| `pnpm check` | Env secret scan, i18n, lint, typecheck, unit tests |
| `pnpm test` / `pnpm test:e2e` | Vitest unit tests / Playwright (needs the app running) |
| `pnpm db:test` / `pnpm db:lint` | pgTAP database tests / schema lint |
| `pnpm db:reset` | Rebuild the local database from migrations |
| `pnpm db:types` | Regenerate `src/types/database.gen.ts` after a migration |

## Layout and rules

- `src/app/api/v1`: mobile REST routes. Each one is `apiRoute(...)` plus one `api.*` RPC.
- `src/server`: auth context, server actions, queries, services.
- `supabase/migrations`: schema, RLS, `api.*` RPCs, `private.*` helpers. `supabase/tests` holds the pgTAP tests.
- Every write goes through an `api.*` RPC. The secret-key client is used only in `src/server/services`.
- Never commit `.env.local`.
