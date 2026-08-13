import { pgTable, serial, integer, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { listingsTable } from './listings';
import { usersTable } from './users';

export const listingReportsTable = pgTable(
  'listing_reports',
  {
    id:         serial('id').primaryKey(),
    listingId:  integer('listing_id').notNull().references(() => listingsTable.id, { onDelete: 'cascade' }),
    reporterId: integer('reporter_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
    reason:     text('reason').notNull(),
    details:    text('details'),
    createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uniq: unique().on(t.listingId, t.reporterId) }),
);
