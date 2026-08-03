# API Server

Express 5 REST API. All business logic lives here.

## Stack
- **Runtime:** Node.js 24, TypeScript
- **Framework:** Express 5
- **Database:** Drizzle ORM → PostgreSQL
- **Logging:** Pino (structured JSON logs)
- **Bundle:** esbuild (compiles to `dist/index.mjs`)

## Folder structure

```
src/
├── index.ts              # Entry point — reads PORT, starts server
├── app.ts                # Express app setup (CORS, body parser, pino-http, routes)
├── lib/
│   ├── logger.ts         # Pino logger instance
│   └── twilio.ts         # WhatsApp OTP sender (graceful no-op when creds missing)
├── middlewares/
│   └── auth.ts           # requireAuth + requireAdmin middleware
└── routes/
    ├── index.ts          # Registers all routers under /api
    ├── health.ts         # GET /healthz
    ├── auth.ts           # POST /auth/otp/request, /auth/otp/verify, GET /auth/me, POST /auth/logout
    ├── users.ts          # PATCH /users/me, GET /users/:id/listings
    ├── listings.ts       # Full CRUD + featured/recent/summary/makes endpoints
    ├── dealers.ts        # Dealer CRUD + staff management + stats
    ├── payments.ts       # Listing fee + premium feature payment recording
    └── admin.ts          # Admin-only: moderate listings, users, dealers
```

## Commands

```bash
# Development (build + start with hot reload via workflow)
pnpm run dev

# Build only
pnpm run build

# Type check (requires lib/db to be built first)
pnpm --filter @workspace/db exec tsc -p tsconfig.json
pnpm run typecheck
```

## Adding a new route

1. Create `src/routes/myresource.ts` — export a Router
2. Import and mount it in `src/routes/index.ts`
3. Add the operation to `lib/api-spec/openapi.yaml`
4. Run `pnpm --filter @workspace/api-spec run codegen` to generate the Zod schema

## Auth middleware

```typescript
import { requireAuth, AuthenticatedRequest } from '../middlewares/auth';

router.get('/protected', requireAuth, (req, res) => {
  const user = (req as AuthenticatedRequest).user; // typed User from DB
  res.json({ userId: user.id });
});
```

## Environment variables

| Var | Required |
|---|---|
| `DATABASE_URL` | ✅ |
| `PORT` | ✅ (set by Replit) |
| `TWILIO_ACCOUNT_SID` | ⚠️ prod only |
| `TWILIO_AUTH_TOKEN` | ⚠️ prod only |
| `TWILIO_WHATSAPP_FROM` | ⚠️ prod only |
| `TWILIO_SMS_FROM` | ⚠️ prod only |
