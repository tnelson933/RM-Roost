import { expect, test } from "@playwright/test";

test("a volunteer's note about an unknown tag leads to the right rider", async ({ page }, info) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", error => pageErrors.push(error));
  const base = { readerName: "Section 4", scannedAt: new Date().toISOString(), handled: false, rider: null as unknown };
  const notes = [
    { ...base, id: 1, tag: "E2801170000002000000ABCD", riderNumber: "45", note: "Blue bike, orange helmet, gray riding gear" },
    { ...base, id: 2, tag: "E28011700000020000001234", riderNumber: null, note: "Red bike, no number plate" },
  ];
  const posts: string[] = [];
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/me") return route.fulfill({ json: { id: 1, email: "organizer@example.test", firstName: "Test", lastName: "Organizer", role: "club_organizer", clubId: 1, tourCompleted: true, permissions: [] } });
    if (pathname === "/api/events/7") return route.fulfill({ json: { id: 7, name: "Browser Test National", date: "2026-08-27", status: "race_day", state: "CO", raceClasses: ["Open"], raceStyle: "motocross" } });
    if (pathname === "/api/events/7/registrations") return route.fulfill({ json: [{ id: 1, riderId: 11, riderName: "Avery Rider", bibNumber: "45", status: "confirmed" }, { id: 2, riderId: 12, riderName: "Blake Rider", bibNumber: "7", status: "confirmed" }] });
    if (pathname === "/api/events/7/tag-notes") return route.fulfill({ json: notes });
    if (route.request().method() === "POST") {
      posts.push(`${pathname} ${route.request().postData()}`);
      if (pathname === "/api/rfid") notes[0].rider = { id: 11, name: "Avery Rider", bib: "45" };
      if (pathname === "/api/events/7/tag-notes/2") notes[1].handled = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/events/7/motos");
  const section = page.getByRole("region", { name: "Tags not found (2)" });
  const rows = section.getByRole("list", { name: "Tags not found" }).getByRole("listitem");
  await expect(rows.first()).toContainText("orange helmet", { timeout: 20_000 });
  // The number they saw already picks the rider; without one the organizer chooses.
  await expect(rows.first().getByRole("combobox")).toHaveValue("11");
  await expect(rows.nth(1).getByRole("button", { name: "Give tag" })).toBeDisabled();
  expect(await section.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await section.screenshot({ path: info.outputPath("tag-notes.png") });

  await rows.first().getByRole("button", { name: "Give tag" }).click();
  await page.getByRole("button", { name: "Give tag" }).last().click();
  const left = page.getByRole("region", { name: "Tags not found (1)" });
  await left.getByRole("button", { name: "Done" }).click();
  const none = page.getByRole("region", { name: "Tags not found (0)" });
  await none.getByRole("button", { name: "Show 2 sorted out" }).click();
  await expect(none.getByRole("list", { name: "Sorted out" })).toContainText("#45 Avery Rider");
  expect(posts).toEqual(['/api/rfid {"riderId":11,"rfidNumber":"E2801170000002000000ABCD","eventId":7}', '/api/events/7/tag-notes/2 {"handled":true}']);
  expect(pageErrors).toEqual([]);
});
