import assert from "node:assert/strict";
import test from "node:test";
import { checkAcknowledgement, checkBrands, checkDefaultClasses, checkPdfUrl, checkWaiverFields, stampEventName, clubClassesAfterEventSave, typedLibraryTrack } from "./clubSettingsInput";

test("waiver links must be files uploaded to RM Roost", () => {
  assert.deepEqual(checkPdfUrl("/api/storage/uploads/53580b70-6d41.pdf", "waiver"), { ok: true, value: "/api/storage/uploads/53580b70-6d41.pdf" });
  assert.deepEqual(checkPdfUrl(null, "waiver"), { ok: true, value: null });
  assert.deepEqual(checkPdfUrl("", "waiver"), { ok: true, value: null });
  for (const bad of ["javascript:alert(1)", "https://evil.example/w.pdf", "/api/storage/../auth/me", "//evil.example/x.pdf", 42]) {
    assert.equal(checkPdfUrl(bad, "waiver").ok, false, String(bad));
  }
});

test("race classes: trimmed, blanks and case-insensitive repeats dropped, rules kept", () => {
  const r = checkDefaultClasses([
    { id: "a", name: "  125cc   Class A " },
    { id: "b", name: "125CC class a" },
    { id: "c", name: "", details: "x" },
    { foo: 1 },
    { id: "d", name: "Vet 30+", details: " Riders 30 and older. " },
  ]);
  assert.ok(r.ok);
  assert.deepEqual(r.value, [{ id: "a", name: "125cc Class A" }, { id: "d", name: "Vet 30+", details: "Riders 30 and older." }]);
  assert.equal(checkDefaultClasses("not-a-list").ok, false);
  assert.equal(checkDefaultClasses([{ id: "x", name: "x".repeat(81) }]).ok, false);
  const noId = checkDefaultClasses([{ name: "Open" }]);
  assert.ok(noId.ok && noId.value[0].id.length > 0);
});

test("brands: trimmed, blanks and repeats dropped", () => {
  assert.deepEqual(checkBrands([" Yamaha ", "yamaha", "", 5, "Fox Racing"]), { ok: true, value: ["Yamaha", "Fox Racing"] });
  assert.equal(checkBrands({}).ok, false);
});

test("signing fields and acknowledgement text", () => {
  assert.ok(checkWaiverFields([{ id: "1", type: "signature", page: 1, x: 0.1, y: 0.2, width: 0.3, height: 0.05 }]).ok);
  assert.equal(checkWaiverFields([{ type: "script", x: 0, y: 0, width: 1, height: 1 }]).ok, false);
  assert.equal(checkWaiverFields([{ type: "name", x: "0", y: 0, width: 1, height: 1 }]).ok, false);
  assert.ok(checkWaiverFields([{ id: "2", type: "event_name", page: 0, x: 0.1, y: 0.1, width: 0.4, height: 0.04 }]).ok);
  assert.deepEqual(checkWaiverFields(null), { ok: true, value: null });
  assert.deepEqual(checkAcknowledgement("Wear a helmet."), { ok: true, value: "Wear a helmet." });
  assert.equal(checkAcknowledgement("x".repeat(50_001)).ok, false);
});

test("a signature keeps the event's name in its Event Name boxes only", () => {
  const layout = [{ type: "event_name", page: 0 }, { type: "name", page: 0 }];
  assert.deepEqual(stampEventName(layout, "Round 3"), [{ type: "event_name", page: 0, value: "Round 3" }, { type: "name", page: 0 }]);
  assert.deepEqual(layout[0], { type: "event_name", page: 0 });
  assert.equal(stampEventName(null, "Round 3"), null);
});

test("a class typed on an event is saved to the club for next time", () => {
  const first = clubClassesAfterEventSave([], { classes: ["250  A", "", "250 a"], details: { "250  A": "Ages 14+" } })!;
  assert.deepEqual(first.map(({ name, details }) => ({ name, details })), [{ name: "250 A", details: "Ages 14+" }]);
  assert.ok(first[0].id);
  assert.equal(clubClassesAfterEventSave(first, { classes: ["250 a"] }), null, "already saved, whatever the case");
  assert.equal(clubClassesAfterEventSave(undefined, { classes: undefined }), null);
});

test("only what this save added or changed is kept", () => {
  const saved = [{ id: "1", name: "450 A", details: "New rules" }];
  // "Vet" was removed from the club's list; saving an old event that has it doesn't bring it back.
  assert.equal(clubClassesAfterEventSave(saved, { classes: ["Vet", "450 A"], classesBefore: ["Vet", "450 A"], details: { "450 A": "Old rules" }, detailsBefore: { "450 A": "Old rules" } }), null);
  assert.deepEqual(clubClassesAfterEventSave(saved, { classes: ["450 A"], classesBefore: ["450 A"], details: { "450 A": "Newer" }, detailsBefore: { "450 A": "Old rules" } }), [{ id: "1", name: "450 A", details: "Newer" }]);
  assert.equal(saved[0].details, "New rules", "the input isn't changed");
});

test("a typed track becomes a library track", () => {
  assert.deepEqual(typedLibraryTrack({ trackName: " Dry  Lake ", location: "", state: "UT" }), { name: "Dry Lake", address: null, city: null, state: "UT", zip: null });
  assert.deepEqual(typedLibraryTrack({ trackName: "MX", streetAddress: "1 Main", location: "Erda", state: "TBD", zip: "abc" }), { name: "MX", address: "1 Main", city: "Erda", state: null, zip: null });
  assert.equal(typedLibraryTrack({ trackName: "  " }), null);
});
