import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** Web Push API subscriptions — one row per browser/device that has granted permission. */
export const pushSubscriptionsTable = pgTable("push_subscriptions", {
  id:        serial("id").primaryKey(),
  userId:    integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  endpoint:  text("endpoint").notNull().unique(),
  p256dh:    text("p256dh").notNull(),
  auth:      text("auth").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_push_subscriptions_user_id").on(t.userId),
]);

export type InsertPushSubscription = typeof pushSubscriptionsTable.$inferInsert;
export type PushSubscription = typeof pushSubscriptionsTable.$inferSelect;
