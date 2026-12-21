import { confirmAction } from "@/components/ConfirmHost";

/**
 * A race and a practice session can't run at once: the reader feeds one of them.
 * The server refuses the second start with 409 and a code; these helpers ask
 * "end the other one and start this?" and, on yes, end it and start again.
 */

interface PracticeConflict { code: "practice_active"; practice: { id: number; name: string } }
interface RaceConflict { code: "race_active"; races: Array<{ id: number; name: string; eventId: number; eventName: string }> }

function conflictOf(err: unknown): PracticeConflict | RaceConflict | null {
  const e = err as { status?: number; data?: unknown } | null;
  if (e?.status !== 409) return null;
  const data = e.data as { code?: string } | null | undefined;
  if (data?.code === "practice_active" || data?.code === "race_active") return data as PracticeConflict | RaceConflict;
  return null;
}

async function send(url: string, body: object): Promise<void> {
  const res = await fetch(url, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(data?.error || "That didn't go through. Try again.");
  }
}

/**
 * Starts a race. If a practice session is running, asks to end it first.
 * Resolves to false when the user said no.
 */
export async function startRaceEndingPractice<T>(start: () => Promise<T>): Promise<T | false> {
  try {
    return await start();
  } catch (err) {
    const conflict = conflictOf(err);
    if (conflict?.code !== "practice_active") throw err;
    const yes = await confirmAction({
      title: "Practice is running",
      description: `Practice "${conflict.practice.name}" is currently active. Do you want me to end the practice so you can start this race?`,
      confirmLabel: "End practice & start race",
    });
    if (!yes) return false;
    await send(`/api/practice/${conflict.practice.id}`, { status: "ended" });
    return await start();
  }
}

/**
 * Starts a practice session. If a race is running, asks to finish it first
 * (the same as its Finish button). Resolves to false when the user said no.
 */
export async function startPracticeEndingRace<T>(start: () => Promise<T>): Promise<T | false> {
  try {
    return await start();
  } catch (err) {
    const conflict = conflictOf(err);
    if (conflict?.code !== "race_active") throw err;
    const names = conflict.races.map(r => `"${r.name}" (${r.eventName})`).join(", ");
    const yes = await confirmAction({
      title: "A race is running",
      description: `A race is currently active: ${names}. Do you want to finish the race and start this practice? Its results stay unofficial until you review and finalize them.`,
      confirmLabel: "Finish race & start practice",
    });
    if (!yes) return false;
    for (const race of conflict.races) await send(`/api/motos/${race.id}`, { status: "completed" });
    return await start();
  }
}
