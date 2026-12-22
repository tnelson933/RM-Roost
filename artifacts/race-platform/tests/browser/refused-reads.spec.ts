import { expect, test } from "@playwright/test";

test("a missed lap shows on the race's card and can be added", async ({ page }, info) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", error => pageErrors.push(error));
  const started = Date.now() - 20 * 60_000;
  const iso = (s: number) => new Date(started + s * 1000).toISOString();
  const base = { readerName: "Finish line", reason: "No moto in progress for this club", cannotAdd: null };
  let reads = [
    { ...base, id: 1, tag: "9abc0001", riderName: "Avery Rider", crossingTime: iso(120), missed: true },
    { ...base, id: 2, tag: "E2801170000002153C61AFB2", riderName: null, crossingTime: iso(700), missed: false },
    { ...base, id: 3, tag: "9abc0009", riderName: "Blake Rider", crossingTime: iso(60), missed: false, cannotAdd: "This transponder or reader isn't registered with RM Roost, so it can't be timed." },
  ];
  const posts: string[] = [];

  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/me") return route.fulfill({ json: { id: 1, email: "organizer@example.test", firstName: "Test", lastName: "Organizer", role: "club_organizer", clubId: 1, tourCompleted: true, permissions: [] } });
    if (pathname === "/api/events/7") return route.fulfill({ json: { id: 7, name: "Browser Test National", date: "2026-08-27", status: "race_day", state: "CO", raceClasses: ["Open"], raceStyle: "motocross" } });
    if (pathname === "/api/events/7/motos") return route.fulfill({ json: [{ id: 70, eventId: 7, name: "Open Moto 1", type: "moto", raceClass: "Open", motoNumber: 1, status: "completed", startedAt: iso(0), completedAt: iso(600), lineup: [] }] });
    if (pathname === "/api/motos/70/refused-reads") return route.fulfill({ json: { missed: reads.filter(r => r.missed).length, reads } });
    const action = /^\/api\/motos\/70\/refused-reads\/(\d+)\/(add|dismiss)$/.exec(pathname);
    if (action) {
      posts.push(`${action[2]} ${action[1]}`);
      reads = reads.filter(r => r.id !== Number(action[1]));
      return route.fulfill({ json: { ok: true, lapNumber: 2, lapTimeMs: 60_000 } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/events/7/motos");
  await page.getByRole("button", { name: /1 possible missed lap/ }).click();
  const dialog = page.getByRole("dialog");
  const list = dialog.getByRole("list", { name: "Reads not counted" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByRole("listitem").first()).toContainText("Avery Rider");
  await expect(list.getByRole("button", { name: "Add lap" })).toHaveCount(2);
  // Nothing runs off the side on a phone.
  expect(await list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await list.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("refused-reads.png") });

  await list.getByRole("button", { name: "Add lap" }).first().click();
  await expect(page.getByText(/Add a lap for Avery Rider at/)).toBeVisible();
  await page.getByRole("button", { name: "Add lap" }).last().click();
  await expect(page.getByText("Lap 2 added", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Reads not counted (2)" })).toBeVisible();
  expect(posts).toEqual(["add 1"]);
  expect(pageErrors).toEqual([]);
});
