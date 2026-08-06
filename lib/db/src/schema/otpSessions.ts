import { pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";

export const otpSessionsTable = pgTable("otp_sessions", {
  id:        serial("id").primaryKey(),
  phone:     text("phone").notNull(),
  otp:       text("otp").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  // Fast lookup during OTP verification; also supports cleanup of expired rows by phone
  index("idx_otp_sessions_phone").on(t.phone),
  index("idx_otp_sessions_expires_at").on(t.expiresAt),
]);

export type OtpSession = typeof otpSessionsTable.$inferSelect;
