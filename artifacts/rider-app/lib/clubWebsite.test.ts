// Run from scripts/: ./node_modules/.bin/tsx --test ../artifacts/rider-app/lib/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { clubWebsiteUrl, websiteLabel } from "./clubWebsite";

test("club website: full addresses are kept, a missing scheme gets https", () => {
  assert.equal(clubWebsiteUrl("https://www.myclub.com/races?y=2026#next"), "https://www.myclub.com/races?y=2026#next");
  assert.equal(clubWebsiteUrl("http://myclub.com"), "http://myclub.com");
  assert.equal(clubWebsiteUrl("HTTPS://MyClub.com/Races"), "https://myclub.com/Races");
  assert.equal(clubWebsiteUrl("  myclub.com "), "https://myclub.com");
  assert.equal(clubWebsiteUrl("facebook.com/OurClub"), "https://facebook.com/OurClub");
  assert.equal(clubWebsiteUrl("//myclub.com"), "https://myclub.com");
  assert.equal(clubWebsiteUrl("myclub.com:8443/a"), "https://myclub.com:8443/a");
});

test("club website: anything that isn't a web address is no link", () => {
  for (const bad of [
    null, undefined, "", "  ", "none", "n/a", "coming soon", "https://", "https://localhost",
    "javascript:alert(1)", "javascript://myclub.com/%0aalert(1)", "data:text/html,hi", "file:///etc/hosts",
    "ftp://myclub.com", "mailto:me@myclub.com", "me@myclub.com", "https://rmroost.com@evil.example", "intent://x.com#Intent;end",
    "https://good.com\\@evil.com",
  ]) assert.equal(clubWebsiteUrl(bad), null, String(bad));
});

test("club website: the label drops the scheme, www and a trailing slash", () => {
  assert.equal(websiteLabel("https://www.myclub.com/"), "myclub.com");
  assert.equal(websiteLabel("http://myclub.com/races"), "myclub.com/races");
});
