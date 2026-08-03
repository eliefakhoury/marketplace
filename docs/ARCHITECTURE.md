# AutoMoto — Architecture

## Overview

AutoMoto is a **monorepo** (pnpm workspaces) with a clear separation between the API server, frontend apps, and shared libraries.

```
┌─────────────────────────────────────────────────────┐
│                    CLIENTS                          │
│                                                     │
│  marketplace (React/Vite)   mobile (Expo, future)  │
│  admin panel (future)       dealer portal (future) │
└──────────────────────┬──────────────────────────────┘
                       │  HTTP  Bearer <token>
                       ▼
┌─────────────────────────────────────────────────────┐
│              API SERVER (Express 5)                 │
│                                                     │
│  /api/auth/*        WhatsApp OTP + sessions         │
│  /api/listings/*    Vehicle listing CRUD            │
│  /api/dealers/*     Dealer management               │
│  /api/payments/*    Payment recording               │
│  /api/users/*       User profile                    │
│  /api/admin/*       Admin moderation                │
└──────────────────────┬──────────────────────────────┘
                       │  Drizzle ORM
                       ▼
┌─────────────────────────────────────────────────────┐
│              PostgreSQL DATABASE                    │
│                                                     │
│  users  sessions  otp_sessions  listings            │
│  dealers  dealer_staff  payments                    │
└─────────────────────────────────────────────────────┘
```

## Request lifecycle

```
Browser → Vite dev server (proxied) → API Server → Drizzle → Postgres
                                           │
                                    requireAuth middleware
                                    (reads sessions table)
```

## Code generation pipeline

`openapi.yaml` is the **single source of truth** for all API contracts.

```
lib/api-spec/openapi.yaml
        │
        ▼  pnpm --filter @workspace/api-spec run codegen
        │
        ├─► lib/api-zod/src/generated/api.ts       (Zod v3 schemas, request body validators)
        └─► lib/api-client-react/src/generated/api.ts  (React Query hooks for all endpoints)
```

After running codegen:
- `api-zod` schemas are imported in API server routes to validate request bodies
- `api-client-react` hooks are imported in frontend apps to fetch data

**Never edit the `generated/` folders by hand.** Changes will be overwritten on next codegen run.

## Auth flow (detailed)

```
User enters phone
      │
      ▼
POST /api/auth/otp/request { phone }
      │
      ├─ Delete any existing OTP for this phone
      ├─ Generate 6-digit OTP
      ├─ Insert into otp_sessions (expires in 10 min)
      └─ Send via Twilio WhatsApp → User's WhatsApp

User enters OTP
      │
      ▼
POST /api/auth/otp/verify { phone, otp }
      │
      ├─ Look up otp_sessions WHERE phone=? AND otp=? AND expires_at > now
      ├─ If not found → 401 Invalid or expired OTP
      ├─ Delete used OTP row
      ├─ Find or create user by phone
      ├─ Insert session (token = 64-char hex, expires in 30 days)
      └─ Return { token, user }

Client stores token in localStorage as "automoto_token"
Every API request: Authorization: Bearer <token>

requireAuth middleware:
      │
      ├─ Extract token from Authorization header
      ├─ JOIN sessions + users WHERE token=?
      ├─ Check session.expires_at > now
      ├─ Check user.is_banned = false
      └─ Attach user to req.user
```

## Listing lifecycle

```
Seller creates listing → status: "pending"
          │
          ▼
Admin reviews in admin panel
          │
    ┌─────┴─────┐
    ▼           ▼
 "live"     "rejected"
(visible   (seller sees
 to all)    rejection reason)
```

A seller can also pay for premium placement:
- `sponsored_banner` → `isFeatured = true`, appears in homepage featured row
- `top_category` → `isTopCategory = true`, appears at top of category browse

## Folder conventions

| Folder | What goes here |
|---|---|
| `artifacts/api-server/src/routes/` | One file per resource group (auth, listings, dealers, etc.). Each file exports a Router. |
| `artifacts/api-server/src/middlewares/` | Express middleware (auth, error handling, etc.) |
| `artifacts/api-server/src/lib/` | Non-route helpers (logger, Twilio client, etc.) |
| `artifacts/marketplace/src/pages/` | One file per route/page |
| `artifacts/marketplace/src/components/` | Shared React components |
| `artifacts/marketplace/src/hooks/` | Custom React hooks (auth, etc.) |
| `lib/db/src/schema/` | One file per database table |

## Key design decisions

| Decision | Rationale |
|---|---|
| Token-based sessions in Postgres (not JWT) | Instant revocation — banning a user or logging out immediately invalidates the session |
| WhatsApp OTP (not SMS) | WhatsApp penetration in West Africa is >90%; cheaper than SMS |
| Prices as integers (no decimal) | XOF has no fractional currency unit; avoids floating-point bugs |
| Orval codegen with Zod v3 patch | Orval 8.23 emits `zod.int()` (Zod v4 syntax); patch-zod.cjs rewrites it to `zod.number()` post-codegen |
| pnpm workspaces monorepo | Shared lib packages (api-zod, api-client-react, db) are compiled once and reused across all frontends |
