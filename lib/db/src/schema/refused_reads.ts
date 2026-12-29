import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { clubsTable } from "./clubs";

/** Reads that arrived but weren't counted, with the reason (deploy/migrations/0061). Kept 7 days. */
export const refusedReadsTable = pgTable("refused_reads", {
  id: serial("id").primaryKey(),
  clubId: integer("club_id").notNull().references(() => clubsTable.id, { onDelete: "cascade" }),
  tag: text("tag").notNull(),
  crossingTime: timestamp("crossing_time", { withTimezone: true }).notNull(),
  reason: text("reason").notNull(),
  /** RefusalKind (race-day-engine refusedReads.ts). */
  kind: text("kind").notNull(),
  readerName: text("reader_name"),
  /** new, added (as a lap of moto_id) or dismissed. */
  status: text("status").notNull().default("new"),
  motoId: integer("moto_id"),
  handledBy: integer("handled_by"),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  /** Set on a handheld's enduro start or finish scan waiting for its partner (deploy/migrations/0067). */
  eventId: integer("event_id"),
  readerId: integer("reader_id"),
  /** Where the handheld was then: "test:12:start,test:12:finish" (deploy/migrations/0069). */
  spots: text("spots"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("refused_reads_club_time_idx").on(table.clubId, table.crossingTime)]);

export type RefusedRead = typeof refusedReadsTable.$inferSelect;
