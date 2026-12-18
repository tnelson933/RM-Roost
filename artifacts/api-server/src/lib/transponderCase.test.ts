import assert from "node:assert/strict";
import test, { after } from "node:test";
import { db, ridersTable, riderTranspondersTable, trackrReadersTable, trackrTranspondersTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { clearRegistryCache, gateTrackrRead, trackrFieldProblem } from "./trackrRegistry";
import { riderIdForTransponder } from "./riderTransponders";

// Transponder numbers match whatever their capitalization (owner, 2026-12-18):
// a number saved in capitals still matches the same number read or typed in
// lower case, and the other way round.

const UPPER_UNIT = "FFFF00C01";
const RIDER_UNIT = "FFFF00C02";
const READER = "TEST-CASE-READER";
let riderId: number | null = null;

async function cleanup() {
  await db.delete(trackrTranspondersTable).where(inArray(trackrTranspondersTable.transponderNumber, [UPPER_UNIT, UPPER_UNIT.toLowerCase()]));
  await db.delete(trackrReadersTable).where(eq(trackrReadersTable.machineId, READER));
  if (riderId != null) {
    await db.delete(riderTranspondersTable).where(eq(riderTranspondersTable.riderId, riderId));
    await db.delete(ridersTable).where(eq(ridersTable.id, riderId));
    riderId = null;
  }
  clearRegistryCache();
}

after(async () => {
  if (process.env.DATABASE_URL) await cleanup();
});

test("a registry number saved in capitals is still registered when read or typed in lower case", async (t) => {
  if (!process.env.DATABASE_URL) return t.skip("DATABASE_URL not set");
  await cleanup();
  await db.insert(trackrTranspondersTable).values({ transponderNumber: UPPER_UNIT, status: "sold" });
  await db.insert(trackrReadersTable).values({ machineId: READER });

  for (const tag of [UPPER_UNIT, UPPER_UNIT.toLowerCase(), "FfFf00c01"]) {
    clearRegistryCache();
    assert.deepEqual(await gateTrackrRead(null, { tag, machineId: READER, where: "Start" }, { paired: true }), { ok: true, trackr: true }, tag);
    assert.equal(await trackrFieldProblem(tag), null, tag);
  }
});

test("a rider's transponder saved in capitals is found from a lower-case read", async (t) => {
  if (!process.env.DATABASE_URL) return t.skip("DATABASE_URL not set");
  await cleanup();
  const [rider] = await db.insert(ridersTable).values({ firstName: "ZZ", lastName: "Case Test" }).returning({ id: ridersTable.id });
  riderId = rider.id;
  await db.insert(riderTranspondersTable).values({ riderId, transponderNumber: RIDER_UNIT, kind: "trackr" });

  assert.equal(await riderIdForTransponder(RIDER_UNIT.toLowerCase()), riderId);
  assert.equal(await riderIdForTransponder(RIDER_UNIT), riderId);
});
