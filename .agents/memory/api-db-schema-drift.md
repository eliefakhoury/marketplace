---
name: API body vs DB schema drift
description: OpenAPI/Zod body schemas and Drizzle table schemas can diverge silently — a field accepted by the API may never reach the DB if it's missing from the INSERT values.
---

# API body vs DB schema drift

## The rule
When adding a new field, check **three** places, not two:
1. `lib/api-spec/openapi.yaml` (defines what the API accepts) → run codegen after
2. `lib/db/src/schema/listings.ts` (defines what the DB stores) → push + rebuild after
3. The route handler's `.values({...})` or `.set({...})` call (actually writes it)

Missing any one of these means the field is silently discarded.

**Why:** `durationDays` was in the OpenAPI spec and the route computed `expiresAt` from it, but was never in the Drizzle schema or the INSERT `.values()`, so it was silently dropped on every listing creation. Similarly, `fuelType` was added to the schema and OpenAPI but not wired into the INSERT `.values()`.

## How to apply
After any field addition, grep for the field name in:
- `lib/db/src/schema/` — must exist as a column
- The relevant route handler `.values(` or `.set(` block — must be present
- `lib/api-spec/openapi.yaml` — must be in the request/response schema
- Run `lib/db push` + `lib/db tsc --build --force` + api-spec codegen in sequence
