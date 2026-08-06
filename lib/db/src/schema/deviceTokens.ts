import { pgTable, serial, integer, text, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const devicePlatformEnum = pgEnum("device_platform", ["ios", "android"]);

/** Expo push tokens registered by the mobile app for each user device. */
export const deviceTokensTable = pgTable("device_tokens", {
  id:        serial("id").primaryKey(),
  userId:    integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token:     text("token").notNull().unique(),
  platform:  devicePlatformEnum("platform"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_device_tokens_user_id").on(t.userId),
]);

export type InsertDeviceToken = typeof deviceTokensTable.$inferInsert;
export type DeviceToken = typeof deviceTokensTable.$inferSelect;
