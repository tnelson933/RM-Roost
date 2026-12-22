import { expect, test } from "@playwright/test";

test("downloading credits puts them in a file, then the store's answer closes them", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", error => pageErrors.push(error));
  const row = { eventId: 7, eventName: "Winter Round 2", eventDate: "2026-12-05", clubName: "Test Club", total: 3, ready: 2, missing: 0, sent: 0, failed: 0, unconfirmed: 0, needsConsent: 1, inFile: 0, fileName: "TestClub-WinterRound2-12-05-2026" };
  const calls: string[] = [];
  let saved: any = null;
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    const body = route.request().postDataJSON?.() ?? null;
    if (pathname === "/api/auth/me") return route.fulfill({ json: { id: 1, email: "admin@example.test", firstName: "RM", lastName: "Admin", role: "super_admin", clubId: null, tourCompleted: true, permissions: [] } });
    if (pathname === "/api/admin/race-gas/settings") {
      if (route.request().method() === "PUT") saved = body;
      return route.fulfill({ json: { enabled: false, showToRiders: false, endpointUrl: null, hasApiKey: false, amount: 15, updatedAt: "2026-12-22T00:00:00Z" } });
    }
    if (pathname === "/api/admin/race-gas/events") return route.fulfill({ json: [row] });
    if (pathname === "/api/admin/race-gas/store-visits") return route.fulfill({ json: [{ source: "maintenance", visits: 1240 }] });
    if (pathname === "/api/admin/race-gas/events/7/file") {
      calls.push(`file again=${body.again}`);
      Object.assign(row, { ready: 0, inFile: 2 });
      return route.fulfill({ json: { credits: [1, 2].map(id => ({ id, firstName: "R", lastName: String(id), streetAddress: "1 Main", city: "Payson", state: "UT", zip: "84651", email: "r@example.test", status: "in_file" })) } });
    }
    if (pathname === "/api/admin/race-gas/events/7/file-result") {
      calls.push(body.action);
      Object.assign(row, { inFile: 0, sent: 2 });
      return route.fulfill({ json: { count: 2 } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/admin/race-gas");
  await expect(page.getByText("1 waiting for OK")).toBeVisible();
  await expect(page.getByText("1,240")).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel" }).click()]);
  expect(file.suggestedFilename()).toBe("TestClub-WinterRound2-12-05-2026.xlsx");
  await expect(page.getByText("2 credits downloaded.")).toBeVisible();
  await page.getByRole("button", { name: "The store added them" }).click();
  await expect(page.getByText("2 sent", { exact: true })).toBeVisible();
  expect(calls).toEqual(["file again=false", "sent"]);

  await page.getByRole("switch", { name: "Show credits to riders" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => saved?.showToRiders).toBe(true);
  expect(pageErrors).toEqual([]);
});
