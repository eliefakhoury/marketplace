import { pgTable, serial, integer, pgEnum } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { dealersTable } from "./dealers";

export const staffRoleEnum = pgEnum("staff_role", ["seller", "manager"]);

export const dealerStaffTable = pgTable("dealer_staff", {
  id: serial("id").primaryKey(),
  dealerId: integer("dealer_id")
    .notNull()
    .references(() => dealersTable.id, { onDelete: "cascade" }),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  role: staffRoleEnum("role").notNull().default("seller"),
});

export type DealerStaff = typeof dealerStaffTable.$inferSelect;
