import { pgTable, serial, integer, text, timestamp } from 'drizzle-orm/pg-core';
import { usersTable } from './users';
import { listingsTable } from './listings';
import { conversationsTable } from './conversations';

export const disputesTable = pgTable('disputes', {
  id:             serial('id').primaryKey(),
  reporterId:     integer('reporter_id').notNull().references(() => usersTable.id),
  reportedId:     integer('reported_id').notNull().references(() => usersTable.id),
  listingId:      integer('listing_id').references(() => listingsTable.id),
  conversationId: integer('conversation_id').references(() => conversationsTable.id),
  reason:         text('reason').notNull(),
  details:        text('details'),
  status:         text('status').notNull().default('open'),
  adminNote:      text('admin_note'),
  createdAt:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt:     timestamp('resolved_at', { withTimezone: true }),
});

export type Dispute = typeof disputesTable.$inferSelect;
