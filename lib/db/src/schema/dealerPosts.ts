import { pgTable, text, integer, timestamp, index } from 'drizzle-orm/pg-core';
import { dealersTable } from './dealers';

export const dealerPostsTable = pgTable('dealer_posts', {
  id:               text('id').primaryKey(),
  dealerId:         integer('dealer_id').notNull().references(() => dealersTable.id, { onDelete: 'cascade' }),
  kind:             text('kind').notNull(),          // 'blog' | 'guide'
  title:            text('title').notNull(),
  coverImage:       text('cover_image'),
  intro:            text('intro'),
  body:             text('body'),
  sectionsJson:     text('sections_json'),           // JSON array [{id,image,text}]
  seoTitle:         text('seo_title'),
  seoDescription:   text('seo_description'),
  sortOrder:        integer('sort_order').notNull().default(0),
  originalCreatedAt:timestamp('original_created_at', { withTimezone: true }),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ([
  index('dealer_posts_dealer_kind_idx').on(t.dealerId, t.kind),
]));
