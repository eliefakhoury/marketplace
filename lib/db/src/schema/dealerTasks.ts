import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { usersTable } from "./users";

/** Tasks assigned by a dealer owner/manager to a specific staff member. */
export const dealerTasksTable = pgTable("dealer_tasks", {
  id:          serial("id").primaryKey(),
  dealerId:    integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  /** The user the task is assigned to (must be a member of dealer_staff). */
  assigneeId:  integer("assignee_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  /** The user who created the task (owner or manager). */
  createdBy:   integer("created_by").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title:       text("title").notNull(),
  description: text("description"),
  status:      text("status").notNull().default("open"), // 'open' | 'done'
  dueDate:     timestamp("due_date", { withTimezone: true }),
  createdAt:   timestamp("created_at", { withTimezone: true }).defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export type DealerTask = typeof dealerTasksTable.$inferSelect;
export type InsertDealerTask = typeof dealerTasksTable.$inferInsert;
