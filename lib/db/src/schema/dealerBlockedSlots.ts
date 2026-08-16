import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

export const dealerBlockedSlotsTable = pgTable("dealer_blocked_slots", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  /** Optional branch filter — null means all branches */
  branchId:  text("branch_id"),
  /** YYYY-MM-DD */
  date:      text("date").notNull(),
  /**
   * HH:MM — when null the whole day is blocked.
   * When set, only the range [startTime, endTime] is blocked.
   */
  startTime: text("start_time"),
  endTime:   text("end_time"),
  /** Optional human-readable reason shown to the team */
  reason:    text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_dealer_blocked_slots_dealer_date").on(t.dealerId, t.date),
]);

export type DealerBlockedSlot       = typeof dealerBlockedSlotsTable.$inferSelect;
export type InsertDealerBlockedSlot = typeof dealerBlockedSlotsTable.$inferInsert;
