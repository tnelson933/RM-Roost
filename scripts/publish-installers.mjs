// Copies a finished release's installers from the private code repo to the public
// downloads repo the website and the apps' auto-update read from.
// Run after a desktop or RM Connect release finishes building:
//   node scripts/publish-installers.mjs desktop-v1.0.143 [connector-v1.0.30 ...]
// Needs the GitHub CLI signed in with access to both repos. Safe to re-run.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FROM = "tnelson933/RM-Roost";
const TO = "tnelson933/RM-Roost-Downloads";
const tags = process.argv.slice(2);
if (!tags.length) { console.error("Usage: node scripts/publish-installers.mjs <tag> [<tag> ...]"); process.exit(1); }
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const quiet = (...args) => { try { execFileSync("gh", args, { stdio: "ignore" }); return true; } catch { return false; } };

for (const tag of tags) {
  const info = JSON.parse(gh("release", "view", tag, "--repo", FROM, "--json", "name,assets"));
  // latest.yml last, so the update feed never names an installer that isn't there yet.
  const names = info.assets.map(a => a.name).sort((a, b) => (a === "latest.yml") - (b === "latest.yml"));
  if (!names.includes("latest.yml")) { console.error(`${tag}: no latest.yml yet; wait for the build to finish.`); process.exit(1); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-installers-"));
  try {
    gh("release", "download", tag, "--repo", FROM, "--dir", dir);
    if (!quiet("release", "view", tag, "--repo", TO)) gh("release", "create", tag, "--repo", TO, "--title", info.name, "--notes", `Installers for ${info.name}.`);
    for (const name of names) gh("release", "upload", tag, path.join(dir, name), "--repo", TO, "--clobber");
    console.log(`${tag}: copied ${names.join(", ")}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
