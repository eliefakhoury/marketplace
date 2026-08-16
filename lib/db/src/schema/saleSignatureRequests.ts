import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

/**
 * Remote signature request: the dealer sends a signing link (via WhatsApp) to the
 * buyer, who opens a public page, draws their signature and returns it digitally.
 * `content` is the exact consent-document text snapshot the buyer signs.
 */
export const saleSignatureRequestsTable = pgTable("sale_signature_requests", {
  id:         serial("id").primaryKey(),
  dealerId:   integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  token:      text("token").notNull().unique(),
  content:    text("content").notNull(),
  docKind:    text("doc_kind").notNull().default("consent"),   // 'invoice' | 'consent' — which document the buyer signs
  channel:    text("channel").notNull().default("whatsapp"),    // 'whatsapp' | 'inapp'
  recipientUserId: integer("recipient_user_id"),                 // AutoMoto account notified for 'inapp'
  saleKind:   text("sale_kind"),                            // 'listing' | 'manual' — the sale this request belongs to
  saleId:     integer("sale_id"),
  buyerName:  text("buyer_name"),
  buyerPhone: text("buyer_phone"),
  status:     text("status").notNull().default("pending"), // pending | signed
  signature:  text("signature"),                            // data:image/png;base64 URL once signed
  signedAt:   timestamp("signed_at", { withTimezone: true }),
  createdBy:  integer("created_by"),
  createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SaleSignatureRequest = typeof saleSignatureRequestsTable.$inferSelect;
