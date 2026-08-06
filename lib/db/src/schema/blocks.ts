import { pgTable, serial, integer, timestamp, unique, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const blocksTable = pgTable(
  "blocks",
  {
    id:        serial("id").primaryKey(),
    blockerId: integer("blocker_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    blockedId: integer("blocked_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.blockerId, t.blockedId),
    // Allow efficient lookup of "all users who have blocked X"
    index("idx_blocks_blocked_id").on(t.blockedId),
  ],
);

export type Block = typeof blocksTable.$inferSelect;
