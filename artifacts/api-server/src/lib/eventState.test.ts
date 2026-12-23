import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT_STATE_REQUIRED, eventStateProblem } from "@workspace/api-zod";

test("an event can't leave draft, or lose its state, without a state", () => {
  assert.equal(eventStateProblem({ sentStatus: "race_day", storedStatus: "draft", storedState: "TBD" }), EVENT_STATE_REQUIRED);
  assert.equal(eventStateProblem({ sentStatus: "race_day", storedStatus: "draft", storedState: "TBD", sentState: "UT" }), null);
  assert.equal(eventStateProblem({ storedStatus: "race_day", storedState: "UT", sentState: "" }), EVENT_STATE_REQUIRED);
  assert.equal(eventStateProblem({ storedStatus: "race_day", storedState: "UT", sentState: null }), EVENT_STATE_REQUIRED);
});

test("drafts can wait, and other edits to an older event aren't blocked", () => {
  assert.equal(eventStateProblem({ storedStatus: "draft", storedState: "TBD", sentState: "TBD" }), null);
  assert.equal(eventStateProblem({ storedStatus: "draft", storedState: "UT", sentState: "" }), EVENT_STATE_REQUIRED, "a state that's set stays set");
  assert.equal(eventStateProblem({ storedStatus: "registration_open", storedState: "", sentStatus: "race_day" }), null);
});
