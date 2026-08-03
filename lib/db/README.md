# Database (lib/db)

PostgreSQL database client and schema definitions using Drizzle ORM.

## Stack
- **ORM:** Drizzle ORM
- **Driver:** `node-postgres` (pg)
- **Migrations:** Drizzle Kit (`push` mode — no migration files, schema is applied directly)

## Schema files

```
src/schema/
├── users.ts         # users table — phone, name, email, role (user|admin), isBanned
├── sessions.ts      # sessions table — token, userId, expiresAt
├── otpSessions.ts   # otp_sessions table — phone, otp, expiresAt (short-lived)
├── listings.ts      # listings table — vehicle details, status, featured flags
├── dealers.ts       # dealers table — dealership profiles, status
├── dealerStaff.ts   # dealer_staff table — junction: users ↔ dealers
└── payments.ts      # payments table — listing_fee, sponsored_banner, top_category
```

## Usage in the API server

```typescript
import { db, usersTable, listingsTable } from '@workspace/db';
import { eq } from 'drizzle-orm';

// Select
const users = await db.select().from(usersTable).where(eq(usersTable.id, 1));

// Insert
const [user] = await db.insert(usersTable).values({ phone: '+225...' }).returning();

// Update
await db.update(listingsTable).set({ status: 'live' }).where(eq(listingsTable.id, 5));

// Delete
await db.delete(sessionsTable).where(eq(sessionsTable.token, token));
```

## Commands

```bash
# Apply schema to the database (run after adding tables or columns)
pnpm run push

# Force push (use carefully — may overwrite data)
pnpm run push-force

# Build TypeScript declarations (required before dependents can typecheck)
tsc -p tsconfig.json
```

## Important: TypeScript compilation

This package uses `composite: true` in its tsconfig. Before running `typecheck` in
any package that imports `@workspace/db`, you must first build this package:

```bash
pnpm --filter @workspace/db exec tsc -p tsconfig.json
pnpm --filter @workspace/api-server run typecheck
```

## Important: Zod compatibility

Do NOT use `drizzle-zod`'s `createInsertSchema` with `z.infer<>` in schema files.
`drizzle-zod` 0.8.x targets Zod v4, but this project uses Zod v3.

✅ Use Drizzle's native type inference instead:
```typescript
export type InsertListing = typeof listingsTable.$inferInsert;
export type Listing       = typeof listingsTable.$inferSelect;
```
