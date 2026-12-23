import { db, clubSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { clubClassesAfterEventSave } from "@workspace/race-day-engine/club-settings-input";
import { logger } from "./logger";

/**
 * Classes typed on an event are saved to the club for its next events. Not
 * called for staff, who can't change the club's classes. The event is already
 * saved, so a failure here is only logged.
 */
export async function saveEventClassesToClub(clubId: number, event: Parameters<typeof clubClassesAfterEventSave>[1]): Promise<void> {
  try {
    await db.transaction(async tx => {
      const [row] = await tx.select({ defaultClasses: clubSettingsTable.defaultClasses })
        .from(clubSettingsTable).where(eq(clubSettingsTable.clubId, clubId)).for("update");
      const defaultClasses = clubClassesAfterEventSave(row?.defaultClasses, event);
      if (!defaultClasses) return;
      await tx.insert(clubSettingsTable).values({ clubId, defaultClasses })
        .onConflictDoUpdate({ target: clubSettingsTable.clubId, set: { defaultClasses } });
    });
  } catch (err) {
    logger.error({ err, clubId }, "Saving an event's new classes to the club failed");
  }
}
