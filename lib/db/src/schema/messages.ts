import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { conversationsTable } from "./conversations";

export const messagesTable = pgTable("messages", {
  id:             serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversationsTable.id, { onDelete: "cascade" }),
  senderId:       integer("sender_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body:           text("body").notNull(),
  imageUrl:       text("image_url"),
  documentUrl:    text("document_url"),
  documentName:   text("document_name"),
  readAt:         timestamp("read_at"),
  createdAt:      timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_messages_conversation_id").on(t.conversationId),
  index("idx_messages_conversation_created").on(t.conversationId, t.createdAt),
]);

export type InsertMessage = typeof messagesTable.$inferInsert;
export type Message       = typeof messagesTable.$inferSelect;
