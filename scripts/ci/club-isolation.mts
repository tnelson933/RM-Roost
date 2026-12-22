// Integration test (CI), from the 2026-12-22 security audit: what one club, or someone
// with no account, must not be able to do. Run it like race-in-charge.mts.
import assert from "node:assert/strict";
import { connect } from "node:net";
import { CLUB, EVENT, pg, RIDER, tag, twoDesktops } from "./two-desktops.mts";

const MOTO = EVENT + 1, STRANGER = RIDER + 90, PRIVATE = ["email", "phone", "dateOfBirth", "streetAddress", "city", "zip", "emergencyContact", "emergencyPhone"];

await twoDesktops(async ({ site, web, a }) => {
  await pg.query("INSERT INTO riders (id, first_name, last_name, email, phone, date_of_birth, street_address, city, zip, emergency_contact, emergency_phone) VALUES ($1, 'Other', 'Clubs', 'private@example.test', '555', '2015-01-01', '1 Private St', 'Moab', '84532', 'Parent', '556')", [STRANGER]);
  const pull = async () => (await web("POST", `/clubs/${CLUB}/sync-pull`, {})).body.riders as Array<Record<string, unknown>>;
  const push = async (body: object) => { const r = await web("POST", `/clubs/${CLUB}/desktop-push`, body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const count = async (table: string) => (await pg.query(`SELECT count(*)::int AS n FROM ${table} WHERE rider_id = $1`, [STRANGER])).rows[0].n as number;

  // 1. A club can't attach another club's rider, so it's never sent their details.
  assert.equal((await web("POST", `/events/${EVENT}/results`, { motoId: MOTO, results: [{ riderId: STRANGER, position: 1, lapTimes: [] }] })).status, 403);
  const lap = { id: 983_901, event_id: EVENT, moto_id: MOTO, rider_id: STRANGER, rfid_number: tag(90), lap_number: 1, lap_time_ms: 60_000, crossing_time: new Date().toISOString() };
  const refused = await push({
    race_results: [{ id: 983_900, event_id: EVENT, moto_id: MOTO, rider_id: STRANGER, position: 1, lap_times: "[]" }],
    lap_crossings: [lap],
    split_crossings: [{ ...lap, id: 983_902, split_sequence: 1 }],
  });
  assert.match(JSON.stringify(refused.skipped.race_results), /not linked to this club/);
  for (const table of ["race_results", "lap_crossings", "split_crossings"]) assert.equal(await count(table), 0, table);
  assert.equal((await pull()).some((r) => r.id === STRANGER), false);
  console.log("ok - a club can't attach another club's rider to its races");

  // 2. One already there from before: only the name and number are sent.
  await pg.query("INSERT INTO race_results (event_id, moto_id, rider_id, race_class, position) VALUES ($1, $2, $3, 'Open', 1)", [EVENT, MOTO, STRANGER]);
  const sent = (await pull()).find((r) => r.id === STRANGER)!;
  assert.equal(sent.firstName, "Other");
  for (const field of PRIVATE) assert.equal(sent[field], null, field);
  assert.equal(JSON.stringify(sent).includes("Private"), false);
  await a.sync();
  assert.deepEqual(a.db.prepare("SELECT first_name, street_address, date_of_birth FROM riders WHERE id = ?").get(STRANGER), { first_name: "Other", street_address: null, date_of_birth: null });
  await pg.query("DELETE FROM race_results WHERE rider_id = $1", [STRANGER]);
  console.log("ok - a rider known only from a result is sent as a name and number");

  // 3. The club's own riders still work, new ones included.
  assert.equal((await web("POST", `/events/${EVENT}/results`, { motoId: MOTO, results: [{ riderId: RIDER + 1, position: 1, lapTimes: [] }] })).status, 201);
  const own = await push({ race_results: [{ id: 983_903, event_id: EVENT, moto_id: EVENT + 2, rider_id: RIDER + 2, position: 1, lap_times: "[60000]" }], lap_crossings: [{ ...lap, id: 983_904, moto_id: EVENT + 2, rider_id: RIDER + 2, rfid_number: tag(2) }] });
  assert.deepEqual(own.skipped, {});
  assert.equal((await pg.query("SELECT rider_id FROM lap_crossings WHERE moto_id = $1", [EVENT + 2])).rows[0].rider_id, RIDER + 2);
  console.log("ok - results and laps for the club's own riders are saved");

  // 4. No request can stop the server.
  const port = Number(new URL(site).port);
  for (const path of ["//", "http://", "//:99999", "/api/connector/ws?token=%", "/api/video/broadcast/1?ticket=%E0%A4%A", "/\\"]) {
    await new Promise<void>((resolve) => {
      const s = connect(port, "127.0.0.1", () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n`));
      s.on("error", () => {}); s.on("close", () => resolve()); setTimeout(() => { s.destroy(); resolve(); }, 400);
    });
    assert.equal((await fetch(`${site}/api/healthz`).catch(() => null))?.status, 200, `the server stopped after "${path}"`);
  }
  console.log("ok - malformed connection requests don't stop the server");
});
