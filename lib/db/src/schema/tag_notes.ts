import { pgTable, serial, integer, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { eventsTable } from "./events";
import { readersTable } from "./readers";

/** A handheld volunteer's note about a tag no rider in the race has (deploy/migrations/0068). */
export const tagNotesTable = pgTable("tag_notes", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => eventsTable.id, { onDelete: "cascade" }),
  /** Emptied when the reader is removed: the note stays. */
  readerId: integer("reader_id").references(() => readersTable.id, { onDelete: "set null" }),
  readerName: text("reader_name"),
  /** Lower case. */
  tag: text("tag").notNull(),
  /** The number they saw on the bike. */
  riderNumber: text("rider_number"),
  note: text("note"),
  scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull(),
  /** Set when the organizer is done with it. */
  handledAt: timestamp("handled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("tag_notes_event_reader_tag_idx").on(t.eventId, t.readerId, t.tag)]);

export type TagNote = typeof tagNotesTable.$inferSelect;
