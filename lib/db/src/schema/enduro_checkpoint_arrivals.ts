import { pgTable, primaryKey, serial, integer, text, timestamp, unique } from "drizzle-orm/pg-core";
import { eventsTable } from "./events";
import { enduroTimeChecksTable } from "./enduro_time_checks";
import { ridersTable } from "./riders";

export const enduroCheckpointArrivalsTable = pgTable(
  "enduro_checkpoint_arrivals",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id").notNull().references(() => eventsTable.id),
    timeCheckId: integer("time_check_id").notNull().references(() => enduroTimeChecksTable.id),
    riderId: integer("rider_id").notNull().references(() => ridersTable.id),
    arrivalTime: timestamp("arrival_time").notNull(),
    recordedBy: text("recorded_by").notNull().default("rfid"),
    /** When it was entered or corrected: the newest entry wins, not the last computer to sync. */
    changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [unique("unique_rider_per_check").on(table.timeCheckId, table.riderId)],
);

/** Arrivals taken out, so an older entry arriving late doesn't bring one back (deploy/migrations/0064). */
export const enduroArrivalRemovalsTable = pgTable("enduro_arrival_removals", {
  eventId: integer("event_id").notNull().references(() => eventsTable.id, { onDelete: "cascade" }),
  timeCheckId: integer("time_check_id").notNull(),
  riderId: integer("rider_id").notNull(),
  removedAt: timestamp("removed_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [primaryKey({ columns: [table.timeCheckId, table.riderId] })]);

export type EnduroCheckpointArrival = typeof enduroCheckpointArrivalsTable.$inferSelect;
