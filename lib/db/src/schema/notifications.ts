import { pgTable, serial, integer, text, boolean, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const notificationTypeEnum = pgEnum("notification_type", [
  "message",
  "listing_approved",
  "listing_rejected",
  "offer_received",
  "boost_activated",
  "search_alert",
  "price_drop",
  "listing_published",
  "system",
  "booking_request",
]);

export const notificationsTable = pgTable("notifications", {
  id:        serial("id").primaryKey(),
  userId:    integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  type:      notificationTypeEnum("type").notNull(),
  title:     text("title").notNull(),
  body:      text("body").notNull(),
  url:       text("url"),
  read:      boolean("read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_notifications_user_id").on(t.userId),
  // Composite: the most common query is "unread notifications for user"
  index("idx_notifications_user_read").on(t.userId, t.read),
]);

export type InsertNotification = typeof notificationsTable.$inferInsert;
export type Notification = typeof notificationsTable.$inferSelect;
