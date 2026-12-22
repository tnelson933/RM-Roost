// Integration test (CI): one computer is in charge of each race.
// The real API and two desktops (each its own offline server, database and sync
// engine) work on the same races. Before 2026-12 whoever synced last won: finishing
// a race on the website ended it on the desktop timing it, and two desktops
// overwrote each other's laps.
//
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/<throwaway> <node 20 or Electron as Node> \
//     --import <tsx loader> scripts/ci/race-in-charge.mts
// API_NODE: the Node that runs the API (default: this one). Refuses non-local databases.
import assert from "node:assert/strict";
import { CLUB, EVENT, pg, RIDER, sleep, tag, twoDesktops } from "./two-desktops.mts";

await twoDesktops(async ({ web, a, b }) => {
  const cloud = {
    moto: async (n: number) => (await pg.query("SELECT * FROM motos WHERE id = $1", [EVENT + n])).rows[0],
    laps: async (n: number) => (await pg.query("SELECT rider_id FROM lap_crossings WHERE moto_id = $1 ORDER BY crossing_time", [EVENT + n])).rows.map((r: any) => r.rider_id - RIDER),
  };
  const begin = async (who: { call: typeof web }, n: number) => { const r = await who.call("PATCH", `/motos/${EVENT + n}`, { status: "in_progress" }); assert.equal(r.status, 200, JSON.stringify(r.body)); return Date.now(); };

  // 1. A race timed on a laptop can't be ended or changed from the website.
  let t = await begin(a, 1);
  assert.equal((await a.read(1, t + 1)).status, 200);
  await a.sync();
  const end = await web("PATCH", `/motos/${EVENT + 1}`, { status: "completed" });
  await a.sync();
  assert.equal(a.moto(1).status, "in_progress", "finishing on the website ended the race on the laptop timing it");
  assert.equal(end.status, 409);
  assert.equal(end.body.code, "race_run_elsewhere");
  for (const [method, p, body] of [["POST", `/motos/${EVENT + 1}/restart`], ["POST", `/motos/${EVENT + 1}/pause`], ["DELETE", `/motos/${EVENT + 1}`], ["POST", "/timing/manual-crossing", { motoId: EVENT + 1, riderId: RIDER + 2 }]] as const) {
    assert.equal((await web(method, p, body)).body?.code, "race_run_elsewhere", `${method} ${p}`);
  }
  console.log("ok - a race timed on a laptop can't be ended or changed from the website");

  // 2. Nor from another laptop. A read there isn't scored, and isn't lost.
  await b.sync();
  assert.equal((await b.call("PATCH", `/motos/${EVENT + 1}`, { status: "completed" })).body.code, "race_run_elsewhere");
  assert.equal((await b.call("GET", `/events/${EVENT}/motos`)).body.find((m: any) => m.id === EVENT + 1).runElsewhere.name.startsWith("another desktop"), true);
  assert.equal((await b.read(3, t + 60_000)).status, 409);
  assert.deepEqual(b.laps(1), [1]);
  await a.call("PATCH", `/motos/${EVENT + 1}`, { status: "completed" });
  await a.sync(); await b.sync();
  assert.equal((await cloud.moto(1)).status, "completed");
  assert.equal(b.moto(1).status, "completed");
  console.log("ok - another laptop can't change it either, and sees it finish");

  // 3. Taken over by the website while the laptop is offline: the laptop follows,
  //    and the laps it hadn't sent are listed, not lost and not scored.
  await begin(a, 2);
  await a.read(1, Date.now());
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 2}/take-over`)).status, 200);
  await sleep(20);
  const offlineRead = Date.now() + 60_000;
  assert.equal((await a.read(2, offlineRead)).status, 200);
  assert.deepEqual(a.laps(2), [1, 2]);
  assert.equal((await web("POST", "/timing/manual-crossing", { motoId: EVENT + 2, riderId: RIDER + 3 })).status, 200);
  await a.sync();
  assert.deepEqual(await cloud.laps(2), [1, 3]);
  assert.deepEqual(a.laps(2), [1, 3]);
  assert.equal(a.moto(2).run_by, null);
  assert.equal(a.waiting(), 0, "nothing stuck");
  await web("PATCH", `/motos/${EVENT + 2}`, { status: "completed" });
  const listed = (await web("GET", `/motos/${EVENT + 2}/refused-reads`)).body;
  assert.deepEqual(listed.reads.map((r: any) => [r.riderId - RIDER, /wasn't running this race/.test(r.reason)]), [[2, true]]);
  await a.sync();
  assert.equal(a.moto(2).status, "completed");
  console.log("ok - after a take-over, the old laptop follows and its unsent laps are listed");

  // 4. A lap removed on the website goes away on the laptops too.
  const lap3 = (await pg.query("SELECT id FROM lap_crossings WHERE moto_id = $1 AND rider_id = $2", [EVENT + 2, RIDER + 3])).rows[0].id;
  assert.equal((await web("DELETE", `/timing/crossings/${lap3}`)).status, 200);
  await a.sync(); await b.sync();
  assert.deepEqual([a.laps(2), b.laps(2)], [[1], [1]]);
  console.log("ok - a lap removed on the website goes away on the laptops");

  // 5. Laptop B takes over without having seen A's latest laps: they arrive and are scored.
  await begin(a, 3); await a.sync(); await b.sync();
  await a.read(4, Date.now() + 5); await a.sync();
  assert.deepEqual(b.laps(3), []);
  assert.equal((await b.call("POST", `/motos/${EVENT + 3}/take-over`)).status, 200);
  assert.equal((await b.read(5, Date.now() + 10)).status, 200);
  await b.sync(); await sleep(1_300); await b.sync(); await a.sync();
  for (const laps of [await cloud.laps(3), a.laps(3), b.laps(3)]) assert.deepEqual(laps, [4, 5]);
  assert.deepEqual((await pg.query("SELECT rider_id, position FROM race_results WHERE moto_id = $1 ORDER BY rider_id", [EVENT + 3])).rows.map((r: any) => r.rider_id - RIDER), [4, 5]);
  assert.equal((await a.call("PATCH", `/motos/${EVENT + 3}`, { status: "completed" })).status, 409);
  console.log("ok - a laptop that takes over gets every lap so far and scores them");

  // 6. Two laptops start the same race while offline: the first to reach the website keeps it.
  await begin(a, 4); await begin(b, 4);
  await a.read(6, Date.now() + 5); await b.read(7, Date.now() + 5);
  await b.sync(); await a.sync(); await b.sync();
  for (const laps of [await cloud.laps(4), a.laps(4), b.laps(4)]) assert.deepEqual(laps, [7]);
  assert.equal(a.waiting() + b.waiting(), 0);
  assert.ok((await pg.query("SELECT 1 FROM refused_reads WHERE club_id = $1 AND tag = $2", [CLUB, tag(6)])).rows.length === 1);
  console.log("ok - two laptops starting the same race end up with one version");

  // 7. A restarted race is free: anyone can run it next.
  assert.equal((await b.call("POST", `/motos/${EVENT + 4}/restart`)).status, 200);
  await b.sync(); await a.sync();
  assert.deepEqual(await cloud.laps(4), []);
  assert.deepEqual(a.laps(4), []);
  await begin(a, 4); await a.sync(); await b.sync();
  assert.equal(b.moto(4).status, "in_progress");
  assert.equal((await b.call("POST", `/motos/${EVENT + 4}/pause`)).status, 409);
  console.log("ok - a restarted race can be run by anyone");

  // 8. Official results: the website is in charge again, without asking.
  await a.call("PATCH", `/motos/${EVENT + 4}`, { status: "completed" });
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 4}/unfinalize`)).status, 409);
  assert.equal((await a.call("POST", `/motos/${EVENT + 4}/finalize`)).status, 200);
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 4}/unfinalize`)).status, 200);
  await a.sync();
  assert.equal(a.moto(4).results_finalized_at, null);
  assert.equal((await a.call("POST", `/motos/${EVENT + 4}/finalize`)).status, 409);
  console.log("ok - once results are official, the website is in charge");

  // 9. The website's clock leaves a laptop's timed race alone.
  await web("PATCH", `/motos/${EVENT + 5}`, { timeLimitMs: 3_000, plusLaps: 0 });
  await a.sync(); await begin(a, 5); await a.sync();
  assert.equal((await cloud.moto(5)).status, "in_progress");
  await sleep(4_500);
  assert.equal((await cloud.moto(5)).time_expired_at, null);
  assert.ok(a.moto(5).time_expired_at);
  console.log("ok - the website's clock doesn't touch a race a laptop is timing");

  // 10. A desktop from before this (it sends no charge) can't write over a tracked race.
  const old = await web("POST", `/clubs/${CLUB}/desktop-push`, { motos: [{ id: EVENT + 5, event_id: EVENT, moto_number: 5, status: "completed" }] });
  assert.deepEqual([old.status, old.body.refusedRaces.map((r: any) => r.id)], [200, [EVENT + 5]]);
  assert.equal((await cloud.moto(5)).status, "in_progress");
  assert.equal((await web("POST", `/clubs/${CLUB}/desktop-push`, { motos: [{ id: EVENT + 6, event_id: EVENT, moto_number: 6, status: "in_progress", started_at: new Date().toISOString() }] })).body.refusedRaces.length, 0);
  assert.equal((await cloud.moto(6)).status, "in_progress");
  console.log("ok - older desktops keep working, but can't overwrite a race someone is running");

  // 11. A tag linked to its rider on the website during a laptop's race: laps already read find them.
  const strayTag = tag(99);
  await begin(b, 7);
  assert.equal((await b.call("POST", "/timing/active/crossing", { rfidNumber: strayTag, crossingTime: new Date(Date.now() + 5).toISOString() })).status, 200);
  await b.sync();
  await pg.query("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES ($1, $2, $3)", [EVENT, RIDER + 8, strayTag]);
  await b.sync(); await sleep(1_300); await b.sync();
  assert.deepEqual([b.laps(7), await cloud.laps(7)], [[8], [8]]);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM race_results WHERE moto_id = $1 AND rider_id = $2", [EVENT + 7, RIDER + 8])).rows[0].n, 1);
  console.log("ok - a tag linked on the website reaches the laps a laptop already read");
});
