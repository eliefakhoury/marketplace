---
name: Enterprise API server architecture
description: Layer separation (Repo/Service/Controller/Route), gotchas, and conventions established during the 2026-08 refactor of artifacts/api-server/src/.
---

## Layer map

| Layer | Path | Responsibility |
|---|---|---|
| Config | `src/config/env.ts` | Typed env var access; throws at startup for missing required vars |
| Types | `src/types/express.d.ts` | Global Express `Request` augmentation (`rawBody`, `user`, `sessionToken`) |
| Repositories | `src/repositories/*.repository.ts` | Pure Drizzle queries, no business logic; barrel at `src/repositories/index.ts` |
| Services | `src/services/*.service.ts` | Business logic, orchestrates repos + libs; barrel at `src/services/index.ts` |
| Formatters | `src/formatters/*.formatter.ts` | Shape DB rows into public API objects (strip `managedByAdminId`, embed seller/dealer) |
| Controllers | `src/controllers/*.controller.ts` | Thin HTTP handlers: validate → call service → format response; barrel at `src/controllers/index.ts` |
| Routes | `src/routes/*.ts` | Registration only: `router.verb(path, [middleware], handler)` |
| Middlewares | `src/middlewares/` | `auth.ts`, `errorHandler.ts`, `rateLimiter.ts` |
| Lib helpers | `src/lib/parseIntParam.ts` | `parseIntParam` / `parseIntQuery` — normalise Express 5 `string | string[]` params |

## Key gotchas

**Barrel export conflict:** `auth.repository.ts` and `user.repository.ts` both had `deleteOtpById`. Renamed user-side to `deletePhoneChangeOtpById` to avoid ambiguity.  
**Why:** TypeScript errors on barrel re-export when two source modules export the same name.

**Device token platform enum:** `deviceTokensTable.platform` is `"ios" | "android" | null`, NOT `string | null`.  
**How to apply:** Use `toPlatformEnum(raw)` helper in `user.repository.ts` before inserting; unknown values become `null`.

**requireAdmin double auth:** Old `requireAdmin` called `requireAuth` as a nested middleware, causing a double DB round-trip when both were applied. New pattern: `requireAdmin` calls `requireAuth` once via `await requireAuth(req, res, () => { authPassed = true; })`.  
**Why:** Prevents double session lookup and makes middleware composition explicit.

**`lib/db` must be rebuilt:** Before running `tsc --noEmit` in `api-server`, run `npx tsc -p lib/db/tsconfig.json` to regenerate `lib/db/dist/`. Otherwise table names added to the schema are invisible to the typecheck.

**`req.params` in Express 5:** Typed as `string | string[]`. Always normalise with `parseIntParam` or `Array.isArray(p) ? p[0] : p` before using.

**Routes not yet refactored:** `routes/dealers.ts`, `routes/payments.ts`, `routes/admin.ts`, `routes/conversations.ts`, `routes/verification.ts`, `routes/bookings.ts`, `routes/procurations.ts` — still monolithic. Apply same Repo/Service/Controller split when working on them.

**Pre-existing TypeScript errors (not introduced by refactor):** `routes/bookings.ts`, `routes/admin.ts`, `routes/verification.ts`, `routes/procurations.ts` have schema drift errors unrelated to this refactor.
