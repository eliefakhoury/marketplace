import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const siteAnnouncementsTable = pgTable('site_announcements', {
  id:        serial('id').primaryKey(),
  message:   text('message').notNull(),
  type:      text('type').notNull().default('info'),
  isActive:  boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});
