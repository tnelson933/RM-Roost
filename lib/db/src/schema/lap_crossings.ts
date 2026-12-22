import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { eventsTable } from "./events";
import { motosTable } from "./motos";
import { ridersTable } from "./riders";

export const lapCrossingsTable = pgTable("lap_crossings", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => eventsTable.id),
  motoId: integer("moto_id").notNull().references(() => motosTable.id),
  riderId: integer("rider_id").references(() => ridersTable.id),
  rfidNumber: text("rfid_number").notNull(),
  crossingTime: timestamp("crossing_time", { withTimezone: true }).notNull(),
  lapNumber: integer("lap_number"),
  lapTimeMs: integer("lap_time_ms"),
  readerId: text("reader_id"),
  antennaId: integer("antenna_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Permanent ID, made where the crossing is recorded (desktop or here) and never
  // changed. Matches a crossing between the two; lap numbers and ids can shift.
  // Null on rows from before 0060.
  syncUid: text("sync_uid").default(sql`(gen_random_uuid())::text`),
}, (table) => [
  index("lap_crossings_moto_rider_lap_time_idx")
    .on(table.motoId, table.riderId, table.lapTimeMs),
  index("lap_crossings_moto_lap_crossing_idx")
    .on(table.motoId, table.lapNumber, table.crossingTime, table.id),
  index("lap_crossings_moto_rfid_crossing_idx")
    .on(table.motoId, table.rfidNumber, table.crossingTime),
  uniqueIndex("lap_crossings_moto_sync_uid_idx").on(table.motoId, table.syncUid),
  // deploy/migrations/0048-race-day-indexes.sql: event-wide lookups and clean-up.
  index("lap_crossings_event_idx").on(table.eventId),
]);

export type LapCrossing = typeof lapCrossingsTable.$inferSelect;
