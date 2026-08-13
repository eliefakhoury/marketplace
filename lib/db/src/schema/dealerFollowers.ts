import { pgTable, serial, integer, timestamp, unique } from 'drizzle-orm/pg-core';
import { usersTable } from './users';
import { dealersTable } from './dealers';

export const dealerFollowersTable = pgTable(
  'dealer_followers',
  {
    id:        serial('id').primaryKey(),
    userId:    integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
    dealerId:  integer('dealer_id').notNull().references(() => dealersTable.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uniq: unique().on(t.userId, t.dealerId) }),
);
