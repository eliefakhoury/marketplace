# AutoMoto — Vehicle Marketplace Platform

West African multi-platform vehicle marketplace (inspired by AutoTrader UK), targeting Francophone West Africa. Users list and browse cars, vans, motorbikes, and electric vehicles. Prices are in XOF CFA (West African franc).

---

## Quick start

```bash
# Install all dependencies
pnpm install

# Push the database schema (requires DATABASE_URL)
pnpm --filter @workspace/db run push

# Regenerate API client from OpenAPI spec
pnpm --filter @workspace/api-spec run codegen

# Start the API server
pnpm --filter @workspace/api-server run dev

# Start the marketplace web app
pnpm --filter @workspace/marketplace run dev
```

---

## Project structure

```
automoto/
├── artifacts/
│   ├── api-server/          # Express 5 REST API — all business logic
│   └── marketplace/         # React/Vite user-facing web app
│
├── lib/
│   ├── api-spec/            # Single source of truth: openapi.yaml + codegen config
│   ├── api-client-react/    # Auto-generated React Query hooks (do not edit by hand)
│   ├── api-zod/             # Auto-generated Zod validation schemas (do not edit by hand)
│   └── db/                  # Drizzle ORM schema + Postgres client
│
├── docs/
│   ├── ARCHITECTURE.md      # System design, data flow, auth model
│   ├── API.md               # All API endpoints with request/response shapes
│   └── DEPLOYMENT.md        # How to deploy to production
│
├── pnpm-workspace.yaml      # Monorepo workspace definition
├── tsconfig.base.json       # Shared TypeScript compiler options
└── replit.md                # This file
```

---

## Monorepo: how packages relate

```
openapi.yaml
    │
    ▼ codegen (Orval)
api-zod ──────────────► api-server (validates request bodies)
api-client-react ──────► marketplace (data fetching hooks)
                └──────► mobile (future)
                └──────► dealer portal (future)
                └──────► admin panel (future)

db ────────────────────► api-server (database queries)
```

**The single source of truth is `lib/api-spec/openapi.yaml`.** Any time you add or change an API endpoint:
1. Edit `openapi.yaml`
2. Run `pnpm --filter @workspace/api-spec run codegen`
3. Implement the route in `artifacts/api-server/src/routes/`

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `SESSION_SECRET` | ✅ | Random string for session signing |
| `PORT` | ✅ (auto) | HTTP port (set by Replit automatically) |
| `TWILIO_ACCOUNT_SID` | ⚠️ prod | Twilio account SID for WhatsApp OTP |
| `TWILIO_AUTH_TOKEN` | ⚠️ prod | Twilio auth token |
| `TWILIO_WHATSAPP_FROM` | ⚠️ prod | Sender number e.g. `whatsapp:+14155238886` |
| `TWILIO_SMS_FROM` | ⚠️ prod | Twilio SMS sender number (plain SMS for boost approval/rejection notifications) |

> **Dev without Twilio:** OTPs are printed to the API server console log. No WhatsApp message is sent. This is intentional — add the Twilio secrets when you're ready for production.

---

## Authentication model

AutoMoto uses **WhatsApp OTP** (no passwords):

1. Client POSTs phone number → `/api/auth/otp/request`
2. Server generates 6-digit OTP, sends via Twilio WhatsApp, stores in `otp_sessions` table (10-min TTL)
3. Client POSTs phone + OTP → `/api/auth/otp/verify`
4. Server returns `{ token, user }` — a 64-char hex session token
5. Client stores token in `localStorage` as `automoto_token`
6. Every subsequent API request includes `Authorization: Bearer <token>`
7. Token is valid for 30 days; logout deletes the session row

**No JWTs.** Sessions are stored in the `sessions` table in Postgres. This makes revocation instant (just delete the row).

---

## Database schema (Drizzle ORM)

Tables in `lib/db/src/schema/`:

| Table | Purpose |
|---|---|
| `users` | All registered users (phone, name, email, role) |
| `sessions` | Active login sessions (token, expiry, userId) |
| `otp_sessions` | In-flight OTP codes (phone, otp, expiry — deleted on use) |
| `listings` | Vehicle listings (make, model, year, price, images, status) |
| `dealers` | Dealership profiles (name, city, status: pending/approved/rejected) |
| `dealer_staff` | Many-to-many: users who work at a dealership |
| `payments` | Payment records (listing_fee, sponsored_banner, top_category) |

**Listing lifecycle:** `pending` → reviewed by admin → `live` or `rejected`

**Dealer lifecycle:** `pending` → reviewed by admin → `approved` or `rejected`

---

## Pricing (XOF CFA)

| Feature | Price |
|---|---|
| Post a listing | 10,000 FCFA |
| Sponsored homepage banner | 25,000 FCFA |
| Top-of-category placement | 15,000 FCFA |

All amounts stored as integers (no decimals). Currency always `XOF`.

---

## User preferences

- Monorepo managed by pnpm workspaces — never use npm or yarn
- TypeScript strict mode throughout
- Zod v3 (not v4) — do not use `zod/v4` import paths in schema files
- Express 5 in the API server
- Wouter (not React Router) in web frontends
- Tailwind CSS v4 + shadcn/ui for component styling
- All user-facing text in French (Francophone West Africa target market)
- Chat with the user in English — the app UI stays French, but replies to the user must be in English
