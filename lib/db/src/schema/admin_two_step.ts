import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** The emailed code a super admin still has to type. One per account; only its hash is stored. */
export const adminSignInCodesTable = pgTable("admin_sign_in_codes", {
  userId: integer("user_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
});

/** Computers a super admin trusted, so they skip the code there until expiresAt. */
export const adminTrustedDevicesTable = pgTable("admin_trusted_devices", {
  tokenHash: text("token_hash").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("admin_trusted_devices_user_idx").on(t.userId)]);
