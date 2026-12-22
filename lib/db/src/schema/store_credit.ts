import { pgTable, serial, integer, text, timestamp, date, index, primaryKey } from "drizzle-orm/pg-core";
import { ridersTable } from "./riders";

/** Every answer to "share my details with the store for my credit" (deploy/migrations/0062). */
export const storeCreditConsentsTable = pgTable("store_credit_consents", {
  id: serial("id").primaryKey(),
  riderId: integer("rider_id").notNull().references(() => ridersTable.id, { onDelete: "cascade" }),
  /** yes | no */
  choice: text("choice").notNull(),
  /** self | guardian */
  givenAs: text("given_as").notNull(),
  /** registration | profile */
  source: text("source").notNull(),
  riderAccountId: integer("rider_account_id"),
  /** The version of the wording they saw (STORE_CREDIT_WORDING). */
  wording: text("wording").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("store_credit_consents_rider_idx").on(table.riderId)]);

/** Visits to the store from RM Roost: a count per day and place, never who. */
export const storeVisitsTable = pgTable("store_visits", {
  day: date("day", { mode: "string" }).notNull(),
  source: text("source").notNull(),
  visits: integer("visits").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.day, table.source] })]);
