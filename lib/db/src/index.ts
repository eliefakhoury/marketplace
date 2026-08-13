import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export * from "./schema";

// Re-export drizzle-orm query helpers so consumers always get the same
// type-resolution as the db instance (avoids dual-version type conflicts).
export {
  eq, ne, and, or, not,
  sql, inArray, isNull, isNotNull,
  gt, gte, lt, lte,
  asc, desc,
  count, sum, avg, min, max,
} from "drizzle-orm";
