import { typedLibraryTrack } from "@workspace/race-day-engine/club-settings-input";
import { getDb } from "../db";

/** Staff can't change the club's classes or Track Library (same rule as the website). */
export function mayChangeClubLists(userId: unknown): boolean {
  const user = getDb().prepare("SELECT role FROM users WHERE id = ?").get(Number(userId) || 0) as { role: string | null } | undefined;
  return user?.role !== "staff";
}

/** The library track with this name, adding one that was typed and isn't there yet (as on the website). */
export function resolveOrAddTrack(clubId: number, typed: Parameters<typeof typedLibraryTrack>[0], mayAdd: boolean): number | null {
  const track = typedLibraryTrack(typed);
  if (!track) return null;
  const db = getDb();
  const found = db.prepare("SELECT id FROM tracks WHERE club_id = ? AND lower(trim(name)) = lower(?) LIMIT 1").get(clubId, track.name) as { id: number } | undefined;
  if (found || !mayAdd) return found?.id ?? null;
  return Number(db.prepare("INSERT INTO tracks (club_id, name, address, city, state, zip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(clubId, track.name, track.address, track.city, track.state, track.zip, new Date().toISOString()).lastInsertRowid);
}
