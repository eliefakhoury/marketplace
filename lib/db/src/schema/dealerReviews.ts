import { pgTable, serial, integer, text, timestamp, index, unique } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { usersTable } from "./users";

export const dealerReviewsTable = pgTable("dealer_reviews", {
  id:               serial("id").primaryKey(),
  dealerId:         integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  userId:           integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  rating:           integer("rating").notNull(),          // 1–5
  comment:          text("comment"),
  dealerReply:      text("dealer_reply"),
  dealerRepliedAt:  timestamp("dealer_replied_at"),
  createdAt:        timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  unique("uniq_dealer_user_review").on(t.dealerId, t.userId),
  index("idx_dealer_reviews_dealer_id").on(t.dealerId),
]);

export type InsertDealerReview = typeof dealerReviewsTable.$inferInsert;
export type DealerReview      = typeof dealerReviewsTable.$inferSelect;
