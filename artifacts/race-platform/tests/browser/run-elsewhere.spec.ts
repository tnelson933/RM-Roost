import { expect, test } from "@playwright/test";

test("a race run on another computer says so, and can be taken over", async ({ page }, info) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", error => pageErrors.push(error));
  let runElsewhere: unknown = { name: "the desktop app (TIMING-LAPTOP)", lastSeenAt: new Date().toISOString() };
  let takeOvers = 0;
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/me") return route.fulfill({ json: { id: 1, email: "organizer@example.test", firstName: "Test", lastName: "Organizer", role: "club_organizer", clubId: 1, tourCompleted: true, permissions: [] } });
    if (pathname === "/api/events/7") return route.fulfill({ json: { id: 7, name: "Browser Test National", date: "2026-08-27", status: "race_day", state: "CO", raceClasses: ["Open"], raceStyle: "motocross" } });
    if (pathname === "/api/events/7/motos") return route.fulfill({ json: [{ id: 70, eventId: 7, name: "Open Moto 1", type: "moto", raceClass: "Open", motoNumber: 1, status: "in_progress", startedAt: new Date(Date.now() - 60_000).toISOString(), completedAt: null, lineup: [], runElsewhere }] });
    if (pathname === "/api/motos/70/refused-reads") return route.fulfill({ json: { missed: 0, reads: [] } });
    if (pathname === "/api/motos/70/take-over") { takeOvers++; runElsewhere = null; return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: [] });
  });
  await page.goto("/events/7/motos");
  const notice = page.getByText("Run on the desktop app (TIMING-LAPTOP)");
  await expect(notice).toBeVisible({ timeout: 30_000 }); // the first page load can be slow
  await notice.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("run-elsewhere.png") });
  await page.getByRole("button", { name: "Take over" }).click();
  await expect(page.getByText(/can't change this race any more/)).toBeVisible();
  expect(takeOvers).toBe(0);
  await page.getByRole("button", { name: "Take over" }).last().click();
  await expect(notice).toBeHidden();
  expect(takeOvers).toBe(1);
  expect(pageErrors).toEqual([]);
});
