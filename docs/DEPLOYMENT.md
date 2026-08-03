# AutoMoto — Deployment Guide

## Prerequisites

- A Replit account with a PostgreSQL database provisioned
- A Twilio account with a WhatsApp-enabled number (or the Twilio Sandbox for testing)
- All environment secrets configured (see below)

---

## Environment secrets (set in Replit)

Go to **Secrets** in the Replit sidebar and add:

| Secret | Value |
|---|---|
| `DATABASE_URL` | Your PostgreSQL connection string (auto-set when you provision a Replit DB) |
| `SESSION_SECRET` | A long random string (e.g. `openssl rand -hex 32`) |
| `TWILIO_ACCOUNT_SID` | From the Twilio Console → Account Info |
| `TWILIO_AUTH_TOKEN` | From the Twilio Console → Account Info |
| `TWILIO_WHATSAPP_FROM` | Your Twilio WhatsApp number, e.g. `whatsapp:+14155238886` |

---

## Database setup

The database schema is managed by **Drizzle Kit**. Run this once on a fresh database, and again any time you add tables or columns:

```bash
pnpm --filter @workspace/db run push
```

This is non-destructive — it only adds new tables/columns. It will not delete data.

> ⚠️ For production: review the generated SQL before running `push` on a live database.
> Use `pnpm --filter @workspace/db run push-force` only if you are sure.

---

## Deploying on Replit

1. Click **Deploy** in the Replit header
2. Select **Reserved VM** or **Autoscale** depending on expected traffic
3. The deployment uses the same environment secrets
4. Both the API server and marketplace web app run behind Replit's proxy

### What runs in production

| Service | Start command | Port |
|---|---|---|
| API Server | `pnpm --filter @workspace/api-server run dev` | From `PORT` env var |
| Marketplace | `pnpm --filter @workspace/marketplace run dev` | From `PORT` env var |

---

## Twilio WhatsApp setup

### Sandbox (testing)
1. Go to Twilio Console → Messaging → Try it out → Send a WhatsApp message
2. Have your test users send the join code to the sandbox number
3. Set `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886`

### Production
1. Apply for a WhatsApp Business Account via Twilio
2. Once approved, use your dedicated number: `TWILIO_WHATSAPP_FROM=whatsapp:+YOURNUMBER`
3. Create a WhatsApp message template for OTP (required by Meta for non-session messages)

---

## Adding a new admin user

Admins are set directly in the database. After a user has registered (logged in at least once):

```sql
UPDATE users SET role = 'admin' WHERE phone = '+2250123456789';
```

There is no self-serve admin creation — this is intentional for security.

---

## Upgrading the API (adding new endpoints)

1. Edit `lib/api-spec/openapi.yaml` — add the new operation with request/response schemas
2. Run codegen: `pnpm --filter @workspace/api-spec run codegen`
3. Implement the route in `artifacts/api-server/src/routes/`
4. Register it in `artifacts/api-server/src/routes/index.ts`
5. The React Query hook is now available automatically in all frontends

---

## Performance notes

- The API server bundles to a single `.mjs` file via esbuild at startup (`dist/index.mjs`)
- Listing browse queries use indexed columns (status, vehicleType, make, price)
- Add database indexes for high-traffic queries once you reach scale:

```sql
CREATE INDEX idx_listings_status ON listings(status);
CREATE INDEX idx_listings_vehicle_type ON listings(vehicle_type);
CREATE INDEX idx_listings_make ON listings(make);
CREATE INDEX idx_listings_price ON listings(price);
CREATE INDEX idx_listings_created_at ON listings(created_at DESC);
CREATE INDEX idx_sessions_token ON sessions(token);
```

---

## Planned artifacts (not yet built)

| Artifact | Path | Purpose |
|---|---|---|
| Admin panel | `/admin/` | React app for listing review and platform moderation |
| Dealer portal | `/dealer/` | React app for dealer inventory and staff management |
| Mobile app | `/mobile` | Expo (React Native) app for iOS and Android |
