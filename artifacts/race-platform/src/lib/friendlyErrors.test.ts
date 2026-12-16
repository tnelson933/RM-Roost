import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's type-stripping runner requires the explicit extension.
import { apiErrorText, NETWORK_ERROR_MESSAGE } from "./friendlyErrors.ts";

test("API client errors show the server's own text, without the HTTP prefix", () => {
  const err = Object.assign(new Error("HTTP 400 Bad Request: Enter a name."), { status: 400, data: { error: "Enter a name." } });
  assert.equal(apiErrorText(err), "Enter a name.");
});

test("API client errors with no server text get a plain line for the status", () => {
  const err = Object.assign(new Error("HTTP 500 Internal Server Error"), { status: 500, data: null });
  assert.match(apiErrorText(err), /server had a problem \(error 500\)/);
});

test("a request that never left shows the network message", () => {
  assert.equal(apiErrorText(new TypeError("Failed to fetch")), NETWORK_ERROR_MESSAGE);
});
