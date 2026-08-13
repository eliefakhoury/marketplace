import { pgTable, serial, integer, varchar, timestamp, text, index } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";
import { usersTable } from "./users";
import { listingInspectionRequestsTable } from "./listingInspectionRequests";

export const INSPECTION_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export type InspectionStatus = typeof INSPECTION_STATUSES[number];

export const CHECKLIST_ITEMS = [
  { id: "bodywork",     label: "Carrosserie",            desc: "Bosses, rayures, rouille" },
  { id: "glass",        label: "Vitres & pare-brise",    desc: "Fissures, impacts" },
  { id: "lighting",     label: "Éclairage",              desc: "Phares, feux, clignotants" },
  { id: "tires",        label: "Pneus",                  desc: "Usure, pression, roue de secours" },
  { id: "brakes",       label: "Freins",                 desc: "Plaquettes, disques, liquide" },
  { id: "suspension",   label: "Suspension",             desc: "Amortisseurs, rotules, roulements" },
  { id: "steering",     label: "Direction",              desc: "Jeu volant, crémaillère, biellettes" },
  { id: "engine",       label: "Moteur",                 desc: "Fuites, niveau huile, courroie" },
  { id: "gearbox",      label: "Boîte de vitesses",      desc: "Passages, fuites, embrayage" },
  { id: "ac",           label: "Climatisation",          desc: "Soufflerie et refroidissement" },
  { id: "battery",      label: "Batterie",               desc: "Voltage, état des bornes" },
  { id: "starting",     label: "Démarrage",              desc: "À froid et à chaud" },
  { id: "dashboard",    label: "Tableau de bord",        desc: "Témoins allumés, compteurs" },
  { id: "interior",     label: "Intérieur",              desc: "Sièges, ceintures, moquette" },
  { id: "windows_roof", label: "Vitres élect. & toit",   desc: "Fonctionnement moteurs" },
  { id: "exhaust",      label: "Échappement",            desc: "Fuites, couleur gaz, bruit" },
  { id: "chassis",      label: "Châssis",                desc: "Intégrité structurelle, soudures" },
  { id: "vin_mileage",  label: "VIN / Kilométrage",      desc: "Cohérence VIN et compteur" },
] as const;

export type ChecklistItemId = typeof CHECKLIST_ITEMS[number]["id"];
export type ChecklistResult = Record<ChecklistItemId, { status: "ok" | "attention" | "defaut" | "na"; note?: string }>;

export const inspectionBookingsTable = pgTable("inspection_bookings", {
  id:                    serial("id").primaryKey(),
  listingId:             integer("listing_id").references(() => listingsTable.id, { onDelete: "cascade" }),
  requesterId:           integer("requester_id").references(() => usersTable.id),
  inspectionRequestId:   integer("inspection_request_id").references(() => listingInspectionRequestsTable.id),
  date:                  varchar("date", { length: 10 }),      // YYYY-MM-DD (nullable — set when scheduled)
  timeSlot:              varchar("time_slot", { length: 5 }),  // HH:MM (nullable — set when scheduled)
  status:                varchar("status", { length: 20 }).notNull().default("pending"),
  inspectorName:    text("inspector_name"),
  checklistJson:    text("checklist_json"),   // JSON: ChecklistResult
  scannerResultUrl: text("scanner_result_url"),
  inspectorNotes:   text("inspector_notes"),
  completedAt:      timestamp("completed_at"),
  createdAt:        timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_inspection_bookings_listing_id").on(t.listingId),
  index("idx_inspection_bookings_status").on(t.status),
  index("idx_inspection_bookings_date").on(t.date),
]);

export type InspectionBooking = typeof inspectionBookingsTable.$inferSelect;
export type InsertInspectionBooking = typeof inspectionBookingsTable.$inferInsert;
