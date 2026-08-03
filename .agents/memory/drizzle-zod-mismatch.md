---
name: Drizzle-Zod v4 mismatch
description: drizzle-zod 0.8.x uses Zod v4 internals; project catalog pins zod to v3.25.76 — z.infer on createInsertSchema fails
---

## Rule
Never use `createInsertSchema` from `drizzle-zod` + `z.infer<>` from `zod` in the same file. The types are incompatible.

**Why:** drizzle-zod 0.8.x emits `ZodInt` (Zod v4 type) in its output schema. The project's `zod` catalog entry is v3.25.76. TypeScript raises TS2344 because `ZodObject<{..., ZodInt, ...}>` does not satisfy `ZodType<any, any, any>` from v3.

**How to apply:** In schema files, use drizzle's built-in TypeScript inference instead:
```ts
export type InsertUser = typeof usersTable.$inferInsert;
export type User    = typeof usersTable.$inferSelect;
```
Do NOT import `z` from `"zod"` or `"zod/v4"` in schema files unless the project upgrades to Zod v4.
