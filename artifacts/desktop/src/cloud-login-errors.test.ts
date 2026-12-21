import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cloudLoginErrorMessage,
  cloudLoginExceptionMessage,
  CLOUD_UNREACHABLE_MESSAGE,
  CLUB_INACTIVE_MESSAGE,
} from "./cloud-login-errors";

const noJargon = (msg: string) => {
  assert.doesNotMatch(msg, /[{}"]error"|\(\d{3}\):|Cloud login failed|<html/i);
};

test("wrong password shows the server's own sentence, not the raw reply", () => {
  const server = "That email and password don't match an organizer account. Check the spelling and that Caps Lock is off.";
  const msg = cloudLoginErrorMessage(401, JSON.stringify({ error: server }));
  assert.equal(msg, server);
  noJargon(msg);
});

test("club inactive code becomes the plain message", () => {
  assert.equal(cloudLoginErrorMessage(403, JSON.stringify({ error: "CLUB_INACTIVE" })), CLUB_INACTIVE_MESSAGE);
  const custom = "Your club membership has been deactivated. Call us.";
  assert.equal(cloudLoginErrorMessage(403, JSON.stringify({ error: "CLUB_INACTIVE", message: custom })), custom);
});

test("server failures and HTML pages never leak through", () => {
  for (const [status, body] of [[502, "<html><body>Bad Gateway</body></html>"], [500, '{"error":"Internal"}'], [401, ""], [418, "{"]] as const) {
    const msg = cloudLoginErrorMessage(status, body);
    noJargon(msg);
    assert.ok(msg.length > 20, msg);
  }
});

test("no response at all says the network can't reach RM Roost", () => {
  assert.equal(cloudLoginExceptionMessage(new TypeError("fetch failed")), CLOUD_UNREACHABLE_MESSAGE);
  assert.equal(cloudLoginExceptionMessage(new Error("getaddrinfo ENOTFOUND www.rmroost.com")), CLOUD_UNREACHABLE_MESSAGE);
  noJargon(cloudLoginExceptionMessage(new Error("Unexpected token < in JSON")));
});
