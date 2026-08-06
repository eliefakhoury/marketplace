import { pgTable, serial, integer, text, timestamp, index, pgEnum } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { conversationsTable } from "./conversations";

export const reportStatusEnum = pgEnum("report_status", ["pending", "reviewed", "dismissed"]);

export const reportsTable = pgTable("reports", {
  id:             serial("id").primaryKey(),
  reporterId:     integer("reporter_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reportedId:     integer("reported_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  conversationId: integer("conversation_id").references(() => conversationsTable.id, { onDelete: "set null" }),
  reason:         text("reason").notNull(),
  status:         reportStatusEnum("status").notNull().default("pending"),
  createdAt:      timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_reports_reporter_id").on(t.reporterId),
  index("idx_reports_reported_id").on(t.reportedId),
  index("idx_reports_status").on(t.status),
  index("idx_reports_conversation_id").on(t.conversationId),
]);

export type Report = typeof reportsTable.$inferSelect;
