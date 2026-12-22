import { pgTable, integer, text, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { clubsTable } from "./clubs";

/** The club's desktop computers, by the id each install makes for itself (deploy/migrations/0063). */
export const clubComputersTable = pgTable("club_computers", {
  id: text("id").notNull(),
  clubId: integer("club_id").notNull().references(() => clubsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.clubId, table.id] })]);
