import { expect, test, type Page } from "@playwright/test";

const me = {
  id: 1, email: "organizer@example.test", name: "Test Organizer", role: "club_organizer",
  clubId: 1, tourCompleted: true, permissions: [],
};
const club = { id: 1, name: "Test Club", state: "UT", contactEmail: "club@example.test", contactPhone: "", website: "", description: "", logoUrl: "" };
const empty = { upcomingEvents: [], recentEvents: [], recentRegistrations: [], notices: [] };

/** Opens the Club Profile tab with a fake API; returns the PATCH paths it sends. */
async function openProfile(page: Page, failing: Record<string, { status: number; error?: string }> = {}) {
  const saves: string[] = [];
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === "PATCH") {
      saves.push(pathname);
      const fail = failing[pathname];
      if (fail) return route.fulfill({ status: fail.status, json: fail.error ? { error: fail.error } : {} });
    }
    if (pathname === "/api/auth/me") return route.fulfill({ json: me });
    if (pathname === "/api/clubs/1") return route.fulfill({ json: club });
    if (pathname.includes("dashboard")) return route.fulfill({ json: empty });
    return route.fulfill({ json: [] });
  });
  await page.goto("/dashboard");
  await page.getByRole("tab", { name: "Club Profile" }).click();
  await expect(page.getByLabel("Club Name")).toHaveValue("Test Club");
  return saves;
}

const save = (page: Page) => page.getByRole("button", { name: "Save Changes" }).click();

test("a blank organizer name is named before anything is sent", async ({ page }) => {
  const saves = await openProfile(page);
  await page.getByLabel("Your Name (Organizer)").fill(" ");
  await save(page);
  await expect(page.getByText("Enter your name in Your Name (Organizer), then save again.")).toBeVisible();
  await expect(page.getByLabel("Your Name (Organizer)")).toBeFocused();
  expect(saves).toEqual([]);
});

test("a blank club name is named before anything is sent", async ({ page }) => {
  const saves = await openProfile(page);
  await page.getByLabel("Club Name").fill("");
  await save(page);
  await expect(page.getByText("Enter a club name, then save again.")).toBeVisible();
  expect(saves).toEqual([]);
});

test("when one of the two saves fails, it says which and why", async ({ page }) => {
  await openProfile(page, { "/api/auth/me": { status: 400, error: "Enter a name." } });
  await save(page);
  await expect(page.getByText("Your name didn't save. Enter a name.", { exact: true })).toBeVisible();
});

test("when both fail for the same reason, it says it once", async ({ page }) => {
  const error = "You're signed out. Sign in again, then try once more.";
  await openProfile(page, { "/api/auth/me": { status: 401, error }, "/api/clubs/1": { status: 401, error } });
  await save(page);
  await expect(page.getByText(`Nothing was saved. ${error}`, { exact: true })).toBeVisible();
});

test("a good save still says Saved", async ({ page }) => {
  const saves = await openProfile(page);
  await save(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(saves.sort()).toEqual(["/api/auth/me", "/api/clubs/1"]);
});
