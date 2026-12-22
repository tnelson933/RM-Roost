import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { ridersTable } from "./riders";

/**
 * Bikes riders can pick for their garage (year, make, model). RM Roost admins
 * manage the list (website /admin/bikes). Migration 0065 loads the first 530.
 */
export const bikeLibraryTable = pgTable("bike_library", {
  id: serial("id").primaryKey(),
  /** "Dirt Bike" or "Quad". */
  category: text("category").notNull(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  /** makeKey / modelKey (@workspace/pricing/bikeLibrary): the same bike written another way. */
  makeKey: text("make_key").notNull(),
  modelKey: text("model_key").notNull(),
  racingClass: text("racing_class"),
  /** Engine size, or "Electric". */
  cc: text("cc"),
  stroke: text("stroke"),
  yearStart: integer("year_start").notNull(),
  /** Null while it is still made. */
  yearEnd: integer("year_end"),
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("bike_library_bike_uq").on(t.makeKey, t.modelKey, t.yearStart),
]);

/** A rider's "My bike isn't listed": what they typed, for an admin to add to the library. */
export const bikeRequestsTable = pgTable("bike_requests", {
  id: serial("id").primaryKey(),
  riderAccountId: integer("rider_account_id"),
  riderId: integer("rider_id").notNull().references(() => ridersTable.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  /** "pending", "added" (now in the library) or "dismissed". */
  status: text("status").notNull().default("pending"),
  resolvedBy: integer("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("bike_requests_status_idx").on(t.status, t.createdAt),
]);

export type BikeLibraryRow = typeof bikeLibraryTable.$inferSelect;
export type BikeRequestRow = typeof bikeRequestsTable.$inferSelect;
