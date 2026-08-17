import { pgTable, serial, integer, pgEnum, index, text } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { dealersTable } from "./dealers";

export const staffRoleEnum = pgEnum("staff_role", ["seller", "manager", "owner", "general", "admin", "forecourt", "demarcheur", "driver"]);

export const dealerStaffTable = pgTable("dealer_staff", {
  id:          serial("id").primaryKey(),
  dealerId:    integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  userId:      integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  role:        staffRoleEnum("role").notNull().default("seller"),
  /** JSON array of Section IDs the staff member may access. null = all sections (full access). */
  permissions: text("permissions"),
  /** Dealer-uploaded profile photo URL (overrides user's own avatarUrl on the storefront). */
  photoUrl:    text("photo_url"),
  /** Branch/location id (from the dealer's branches JSON) this staff member is assigned to. null = all/main. */
  branch:      text("branch"),
  /** scrypt-hashed 4-digit portal PIN. null = not yet set. */
  staffPin:    text("staff_pin"),
}, (t) => [
  index("idx_dealer_staff_dealer_id").on(t.dealerId),
  index("idx_dealer_staff_user_id").on(t.userId),
]);

export type DealerStaff = typeof dealerStaffTable.$inferSelect;
