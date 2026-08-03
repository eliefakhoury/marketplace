import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { conversationsTable } from "./conversations";

export const reportsTable = pgTable("reports", {
  id:             serial("id").primaryKey(),
  reporterId:     integer("reporter_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reportedId:     integer("reported_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  conversationId: integer("conversation_id").references(() => conversationsTable.id, { onDelete: "set null" }),
  reason:         text("reason").notNull(),
  status:         text("status").notNull().default("pending"), // pending | reviewed | dismissed
  createdAt:      timestamp("created_at").notNull().defaultNow(),
});

export type Report = typeof reportsTable.$inferSelect;
