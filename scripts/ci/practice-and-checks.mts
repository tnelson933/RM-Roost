// Integration test (CI): practice sessions and enduro time checks with the website
// and two desktops. One computer runs each practice, but laps from anywhere count.
// For time checks the newest entry wins, whoever syncs last. Before 2026-12-22 the
// last computer to sync won, and a practice started offline could take a number
// already used by another club and lose its laps.
// Run it like race-in-charge.mts.
import assert from "node:assert/strict";
import { CLUB, EVENT, pg, RIDER, sleep, tag, twoDesktops, type Desktop } from "./two-desktops.mts";

const PRACTICE = { name: "Open practice", venueName: "Test Track", debounceMs: 1_000 };
const rows = async (sql: string, args: unknown[] = []) => (await pg.query(sql, args)).rows as any[];

await twoDesktops(async ({ web, a, b }) => {
  const begin = async (who: { call: typeof web }, name: string) => {
    const r = await who.call("POST", "/practice", { ...PRACTICE, name });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as number;
  };
  const read = async (who: { call: typeof web }, id: number, rider: number, at: number) => {
    const r = await who.call("POST", `/practice/${id}/crossing`, { rfidNumber: tag(rider), crossingTime: new Date(at).toISOString() });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  };
  const local = (d: Desktop, name: string) => d.db.prepare("SELECT * FROM practice_sessions WHERE name = ?").all(name) as any[];
  const localLaps = (d: Desktop, name: string) => (d.db.prepare("SELECT c.rider_id AS r, c.lap_number AS l FROM practice_crossings c JOIN practice_sessions s ON s.id = c.session_id WHERE s.name = ? ORDER BY c.crossing_time").all(name) as any[]).map((c) => `${c.r - RIDER}:${c.l}`);
  const cloudLaps = async (name: string) => (await rows("SELECT c.rider_id AS r, c.lap_number AS l FROM practice_crossings c JOIN practice_sessions s ON s.id = c.session_id WHERE s.name = $1 AND s.club_id = $2 ORDER BY c.crossing_time", [name, CLUB])).map((c) => `${c.r - RIDER}:${c.l}`);
  const cloudPractice = async (name: string) => rows("SELECT * FROM practice_sessions WHERE name = $1 AND club_id = $2", [name, CLUB]);
  const everywhere = async (name: string, laps: string[]) => {
    assert.deepEqual(await cloudLaps(name), laps, "website");
    assert.deepEqual(localLaps(a, name), laps, "laptop A");
    assert.deepEqual(localLaps(b, name), laps, "laptop B");
  };

  // 1. Two laptops start different practices offline, which get the same number.
  const t0 = Date.now() - 300_000;
  const idA = await begin(a, "Morning A"), idB = await begin(b, "Morning B");
  await read(a, idA, 1, t0); await read(a, idA, 1, t0 + 60_000); await read(b, idB, 2, t0);
  await a.sync(); await b.sync(); await a.sync(); await b.sync();
  assert.deepEqual([(await cloudPractice("Morning A")).length, (await cloudPractice("Morning B")).length], [1, 1], "each practice is on the website once");
  await everywhere("Morning A", ["1:1", "1:2"]);
  await everywhere("Morning B", ["2:1"]);
  assert.equal(a.waiting() + b.waiting(), 0);
  console.log("ok - practices started offline on two laptops are both kept, with their laps");

  // 2. A practice run on a laptop can't be stopped or replaced from somewhere else.
  for (const [who, name] of [[a, "Morning A"], [b, "Morning B"]] as const) assert.equal((await who.call("PATCH", `/practice/${local(who, name)[0].id}`, { status: "ended" })).status, 200);
  await a.sync(); await b.sync(); await a.sync();
  const main = await begin(a, "Main"), t = Date.now() - 200_000;
  await a.sync(); await b.sync();
  const mainId = local(a, "Main")[0].id;
  for (const who of [web, b.call]) {
    for (const [method, p, body] of [["PATCH", `/practice/${mainId}`, { status: "ended" }], ["DELETE", `/practice/${mainId}`], ["POST", "/practice", { ...PRACTICE, name: "Over it" }]] as const) {
      const r = await who(method, p, body);
      assert.deepEqual([r.status, r.body?.code], [409, "race_run_elsewhere"], `${method} ${p}`);
    }
  }
  assert.match((await web("GET", "/practice")).body.find((s: any) => s.id === mainId).runElsewhere.name, /desktop app/);
  assert.equal((await a.call("GET", "/practice")).body.find((s: any) => s.id === mainId).runElsewhere, null);
  assert.equal(main, mainId);
  console.log("ok - a practice run on a laptop can't be stopped or replaced from the website or another laptop");

  // 3. Laps read on any computer count, in time order; one pass seen twice is one lap.
  await read(a, mainId, 3, t); await read(a, mainId, 3, t + 120_000);
  await read(b, mainId, 3, t + 60_000); // between A's two
  await read(b, mainId, 3, t + 120_400); // A's second pass, seen by B too
  await a.sync(); await b.sync();
  await read({ call: web }, mainId, 4, Date.now());
  await a.sync(); await b.sync(); await a.sync();
  await everywhere("Main", ["3:1", "3:2", "3:3", "4:1"]);
  assert.deepEqual((await rows("SELECT lap_time_ms AS ms FROM practice_crossings WHERE session_id = $1 AND rider_id = $2 ORDER BY crossing_time", [mainId, RIDER + 3])).map((r) => r.ms), [null, 60_000, 60_000]);
  console.log("ok - laps read on every computer count once, numbered in time order");

  // 4. Taken over by the website while the laptop is offline: the laptop follows, its laps count.
  assert.equal((await web("POST", `/practice/${mainId}/take-over`)).status, 200);
  await read(a, mainId, 5, Date.now() + 1_000);
  await a.call("PATCH", `/practice/${mainId}`, { status: "ended" });
  await a.sync();
  assert.equal((await cloudPractice("Main"))[0].status, "active", "the old laptop ended it after losing it");
  assert.equal(local(a, "Main")[0].status, "active");
  await b.sync();
  await everywhere("Main", ["3:1", "3:2", "3:3", "4:1", "5:1"]);
  assert.equal((await web("PATCH", `/practice/${mainId}`, { status: "ended" })).status, 200);
  await a.sync(); await b.sync();
  assert.deepEqual([local(a, "Main")[0].status, local(b, "Main")[0].status], ["ended", "ended"]);
  console.log("ok - after a take-over the old laptop follows, and its laps still count");

  // 5. The website's countdown leaves a laptop's practice alone.
  assert.equal((await a.call("POST", "/practice", { ...PRACTICE, name: "Timed", durationMinutes: 1 })).status, 201);
  await a.sync();
  const timedId = local(a, "Timed")[0].id;
  await pg.query("UPDATE practice_sessions SET started_at = now() - interval '5 minutes' WHERE id = $1", [timedId]);
  await sleep(2_500);
  assert.equal((await cloudPractice("Timed"))[0].status, "active");
  await a.call("PATCH", `/practice/${timedId}`, { status: "ended" });
  await a.sync(); await b.sync();
  assert.equal((await cloudPractice("Timed"))[0].status, "ended");
  console.log("ok - the website's countdown doesn't end a practice a laptop is running");

  // 6. Once it has ended anyone can change it, and a delete reaches every computer.
  assert.equal((await b.call("PATCH", `/practice/${timedId}`, { name: "Renamed" })).status, 200);
  await b.sync(); await a.sync();
  assert.deepEqual([(await cloudPractice("Renamed")).length, local(a, "Renamed").length], [1, 1]);
  assert.equal((await a.call("DELETE", `/practice/${timedId}`)).status, 204);
  assert.equal((await web("DELETE", `/practice/${mainId}`)).status, 204);
  await a.sync(); await b.sync();
  assert.deepEqual([(await cloudPractice("Renamed")).length, local(b, "Renamed").length, local(a, "Renamed").length], [0, 0, 0]);
  assert.deepEqual([local(a, "Main").length, local(b, "Main").length], [0, 0]);
  assert.equal(a.waiting() + b.waiting(), 0);
  console.log("ok - an ended practice can be changed anywhere, and a delete reaches every computer");

  // 7. Desktops from before this still sync practices, but can't change one being run.
  const old = (s: object) => web("POST", `/clubs/${CLUB}/desktop-push`, s);
  await begin({ call: web }, "Web practice");
  const webId = (await cloudPractice("Web practice"))[0].id;
  const oldPush = await old({ practice_sessions: [{ id: 983_777, name: "Old laptop", status: "ended" }], practice_crossings: [{ id: 983_777, session_id: 983_777, rfid_number: tag(1), crossing_time: new Date(t).toISOString(), lap_number: 1 }] });
  assert.deepEqual([oldPush.status, oldPush.body.skipped], [200, {}]);
  assert.deepEqual((await cloudLaps("Old laptop")).length, 1);
  await a.sync();
  assert.equal((await a.call("PATCH", `/practice/${webId}`, { status: "ended" })).status, 409);
  console.log("ok - older desktops keep syncing practices");

  // 8. Time checks: the newest entry wins, whoever syncs last.
  await pg.query("UPDATE events SET race_style = 'enduro' WHERE id = $1", [EVENT]);
  const setup = await web("PUT", `/events/${EVENT}/time-checks`, { timeChecks: [{ checkNumber: 1, name: "Creek", targets: [] }, { checkNumber: 2, name: "Ridge", targets: [] }], penaltyConfig: null });
  assert.equal(setup.status, 200, JSON.stringify(setup.body));
  const creek = setup.body[0].id;
  await a.sync(); await b.sync();
  const at = (minutes: number) => new Date(Date.UTC(2026, 11, 22, 10, minutes)).toISOString();
  const arrive = async (who: typeof web, rider: number, minutes: number) => { const r = await who("POST", `/events/${EVENT}/time-checks/${creek}/arrivals`, { riderId: RIDER + rider, arrivalTime: at(minutes) }); assert.equal(r.status, 200, JSON.stringify(r.body)); await sleep(30); };
  const leave = async (who: typeof web, rider: number) => { assert.equal((await who("DELETE", `/events/${EVENT}/time-checks/${creek}/arrivals/${RIDER + rider}`)).status, 200); await sleep(30); };
  const show = (list: any[]) => list.map((r) => `${r.rider_id - RIDER}@${new Date(r.arrival_time).getUTCMinutes()}`).sort();
  const arrivals = async () => [
    show(await rows("SELECT rider_id, arrival_time AT TIME ZONE 'UTC' AS arrival_time FROM enduro_checkpoint_arrivals WHERE time_check_id = $1", [creek])),
    ...[a, b].map((d) => show(d.db.prepare("SELECT rider_id, arrival_time FROM enduro_checkpoint_arrivals WHERE time_check_id = ?").all(creek))),
  ];
  await arrive(a.call, 1, 10); // A enters it, then the website corrects it, then A syncs
  await arrive(web, 1, 11);
  await arrive(web, 2, 20); // the website enters it, then B corrects it
  await b.sync(); await arrive(b.call, 2, 21);
  await arrive(b.call, 3, 30); await arrive(a.call, 4, 40); // different riders on both
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(await arrivals(), Array(3).fill(["1@11", "2@21", "3@30", "4@40"]));
  console.log("ok - the newest time check entry wins, and entries from every computer are kept");

  // 9. The same when one is removed.
  await arrive(a.call, 3, 31); await leave(web, 3); // removed after A's correction
  await leave(b.call, 4); await arrive(web, 4, 41); // entered again after B removed it
  await leave(b.call, 2);
  await b.sync(); await a.sync(); await b.sync();
  assert.deepEqual(await arrivals(), Array(3).fill(["1@11", "4@41"]));
  assert.equal(a.waiting() + b.waiting(), 0);
  console.log("ok - a removed arrival stays removed, and a newer entry survives an older removal");

  // 10. And for the setup of the checks themselves.
  await pg.query("DELETE FROM enduro_checkpoint_arrivals WHERE event_id = $1", [EVENT]);
  await a.sync();
  const save = async (who: typeof web, name: string) => { const r = await who("PUT", `/events/${EVENT}/time-checks`, { timeChecks: [{ checkNumber: 1, name, targets: [] }], penaltyConfig: null }); assert.equal(r.status, 200, JSON.stringify(r.body)); await sleep(30); };
  const names = async () => [(await rows("SELECT name FROM enduro_time_checks WHERE event_id = $1", [EVENT])).map((r) => r.name), ...[a, b].map((d) => (d.db.prepare("SELECT name FROM enduro_time_checks WHERE event_id = ?").all(EVENT) as any[]).map((r) => r.name))];
  await save(a.call, "Older"); await save(web, "Newer");
  await a.sync(); await b.sync();
  assert.deepEqual(await names(), [["Newer"], ["Newer"], ["Newer"]]);
  await save(a.call, "Newest");
  await a.sync(); await b.sync();
  assert.deepEqual(await names(), [["Newest"], ["Newest"], ["Newest"]]);
  console.log("ok - the newest save of the time check setup wins");
});
