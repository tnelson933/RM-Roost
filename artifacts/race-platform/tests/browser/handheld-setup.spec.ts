import { expect, test, type Page } from "@playwright/test";

const me = {
  id: 1, email: "organizer@example.test", name: "Test Organizer", role: "club_organizer",
  clubId: 1, tourCompleted: true, permissions: [],
};
const race = { id: 7, name: "Winter Enduro", date: "2030-01-05", enduro: true, spots: [{ key: "check:5", label: "Section 4 (time check)", takenBy: null }] };
const code = () => ({ code: "016657", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });

/** Opens Reader Setup with a fake API. `state.connected` is the handheld having used its code. */
async function openSetup(page: Page, { published = true, handhelds = 0 } = {}) {
  const state = { connected: false, count: handhelds };
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    const post = route.request().method() === "POST";
    if (pathname === "/api/auth/me") return route.fulfill({ json: me });
    if (pathname === "/api/config/handheld-release") return route.fulfill({ json: published ? { version: "1.2.1", url: "https://example.test/app.apk" } : { version: null, url: null } });
    if (pathname === "/api/readers/hand-scanners/races") return route.fulfill({ json: [race] });
    if (pathname === "/api/readers/hand-scanners" && post) { state.count = 1; return route.fulfill({ status: 201, json: { id: 3, code: code() } }); }
    if (pathname === "/api/readers/hand-scanners/3/code") return route.fulfill({ json: code() });
    if (pathname === "/api/readers/hand-scanners") {
      return route.fulfill({ json: state.count === 0 ? [] : [{
        id: 3, name: "Section 4", token: "t", lastSeenAt: null, connectedAt: state.connected ? new Date().toISOString() : null,
        placements: [{ eventId: 7, eventName: race.name, eventDate: race.date, where: "Section 4 (time check)" }],
      }] });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/rfid/setup#handhelds");
  await expect(page.getByRole("heading", { name: "Handheld scanners" })).toBeVisible();
  return state;
}

async function addHandheld(page: Page) {
  await page.getByRole("button", { name: "Add a handheld" }).click();
  await page.getByRole("button", { name: "Next: get the code" }).click();
}

const qr = (page: Page) => page.getByRole("img", { name: "QR code: get the RM Handheld app" });

test("a new handheld gets the app's QR code, then the 6-digit code, then turns green", async ({ page }, info) => {
  const state = await openSetup(page);
  await addHandheld(page);
  await expect(page.getByText("1. Put the RM Handheld app on the scanner")).toBeVisible();
  await expect(qr(page)).toHaveCount(1);
  await expect(qr(page)).toBeVisible();
  await expect(page.getByText("/api/handheld-app").first()).toBeVisible();
  await expect(page.getByText("2. Type this code into the app")).toBeVisible();
  await expect(page.getByTestId("handheld-code")).toHaveText("016 657");
  await expect(page.getByText(/different kind of scanner|\/scan\b|\/crossing/)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("setup.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  state.connected = true;
  await expect(page.getByText("Section 4 is connected")).toBeVisible();
});

for (const handhelds of [0, 1]) test(`the app is always in view, with ${handhelds} handhelds`, async ({ page }, info) => {
  await openSetup(page, { handhelds });
  const box = page.getByRole("region", { name: "RM Handheld app" });
  await expect(box).toContainText("Newest version: 1.2.1.");
  await expect(qr(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("app-box.png"), fullPage: true });
  await expect(page.getByText("No camera? Type this into the scanner's browser:")).toBeVisible();
});

test("before the app is published there is no QR code that leads nowhere", async ({ page }) => {
  await openSetup(page, { published: false });
  await addHandheld(page);
  await expect(page.getByText("The app isn't ready to download here yet.").first()).toBeVisible();
  await expect(qr(page)).toHaveCount(0);
});
