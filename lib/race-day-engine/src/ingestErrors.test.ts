import { test } from "node:test";
import assert from "node:assert/strict";
import { ingestErrorStatus } from "./ingestErrors";

class EnduroCrossingRejected extends Error {}
class DrizzleQueryError extends Error {}

test("a refusal is final; a failed save is sent again", () => {
  assert.equal(ingestErrorStatus(new Error("This moto isn't running.")), 409);
  assert.equal(ingestErrorStatus(new EnduroCrossingRejected("No open start")), 409);
  // SQLite and Postgres errors carry a code; library errors have their own class.
  assert.equal(ingestErrorStatus(Object.assign(new Error("database is locked"), { code: "SQLITE_BUSY" })), 503);
  assert.equal(ingestErrorStatus(new DrizzleQueryError("Failed query")), 503);
  assert.equal(ingestErrorStatus(new TypeError("x is undefined")), 503);
  assert.equal(ingestErrorStatus(undefined), 503);
});
