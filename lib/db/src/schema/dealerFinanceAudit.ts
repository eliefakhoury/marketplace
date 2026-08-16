import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

/**
 * Append-only audit trail for the dealer accounting section.
 * Immutability is enforced at the database level by a trigger
 * (see lib/db/sql/dealer_expenses.sql) that rejects UPDATE and DELETE.
 */
export const dealerFinanceAuditTable = pgTable("dealer_finance_audit", {
  id:          serial("id").primaryKey(),
  dealerId:    integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  actorUserId: integer("actor_user_id"),
  /** Snapshot of the actor's display name at the time of the action. */
  actorName:   text("actor_name"),
  action:      text("action").notNull(),   // created | updated | deleted | sold
  entity:      text("entity").notNull(),   // expense | sale
  entityId:    integer("entity_id"),
  /** Human-readable summary of what changed (before → after). */
  details:     text("details").notNull(),
  createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_finance_audit_dealer_created").on(t.dealerId, t.createdAt),
]);

export type DealerFinanceAudit = typeof dealerFinanceAuditTable.$inferSelect;
export type InsertDealerFinanceAudit = typeof dealerFinanceAuditTable.$inferInsert;
