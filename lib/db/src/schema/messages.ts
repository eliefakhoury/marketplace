import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { conversationsTable } from "./conversations";

export const messagesTable = pgTable("messages", {
  id:             serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversationsTable.id, { onDelete: "cascade" }),
  senderId:       integer("sender_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body:           text("body").notNull(),
  readAt:         timestamp("read_at"),
  createdAt:      timestamp("created_at").notNull().defaultNow(),
});

export type InsertMessage = typeof messagesTable.$inferInsert;
export type Message       = typeof messagesTable.$inferSelect;
