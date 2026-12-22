import { expect, test, type Page } from "@playwright/test";

const credits = (state: string) => [{ eventId: 7, eventName: "Winter Series Round 2 at Dusty Canyon Raceway", eventDate: "2026-12-05", amount: 15, state }];

async function mock(page: Page, handle: (path: string, method: string, body: any) => unknown) {
  await page.route("**/api/**", async route => {
    const req = route.request();
    const answer = handle(new URL(req.url()).pathname, req.method(), req.postDataJSON?.() ?? null);
    return route.fulfill({ json: answer ?? [] });
  });
}

test("a parent agrees for their child, and can stop", async ({ page }, info) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", error => pageErrors.push(error));
  const sent: any[] = [];
  const riders = [
    { riderId: 1, name: "Avery Rider", isMinor: true, consent: null as string | null, missing: [], credits: credits("needs_ok") },
    { riderId: 2, name: "Blake Rider", isMinor: false, consent: "yes", missing: ["Zipcode"], credits: credits("needs_info") },
  ];
  await mock(page, (path, method, body) => {
    if (path === "/api/rider/auth/me") return { id: 1, email: "parent@example.test", firstName: "Pat", lastName: "Rider", emailVerified: true };
    if (path === "/api/public/store-credit") return { enabled: true, amount: 15 };
    if (path === "/api/rider/store-credits/1/consent" && method === "PUT") {
      sent.push(body);
      riders[0] = { ...riders[0], consent: body.choice, credits: credits(body.choice === "yes" ? "on_the_way" : "needs_ok") };
    }
    if (path.startsWith("/api/rider/store-credits")) return { enabled: true, amount: 15, riders };
    return undefined;
  });

  await page.goto("/rider/store-credit");
  const card = page.getByRole("region", { name: "Avery Rider" });
  await expect(card).toContainText("$15.00 is waiting");
  await expect(card.getByRole("button", { name: "Get my credit" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("store-credit.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await card.getByRole("checkbox", { name: /I'm the parent or legal guardian of Avery Rider/ }).check();
  await card.getByRole("button", { name: "Get my credit" }).click();
  await expect(card).toContainText("On its way");
  await card.getByRole("button", { name: "Stop sharing" }).click();
  await expect(card).toContainText("$15.00 is waiting");
  expect(sent).toEqual([{ choice: "yes", asGuardian: true }, { choice: "no", asGuardian: false }]);
  await expect(page.getByRole("region", { name: "Blake Rider" })).toContainText("The store also needs: zipcode");
  expect(pageErrors).toEqual([]);
});

test("the old RM Cash address opens Store credit; hidden until RM Roost turns it on", async ({ page }) => {
  await mock(page, path => {
    if (path === "/api/rider/auth/me") return { id: 1, email: "parent@example.test", firstName: "Pat", lastName: "Rider", emailVerified: true };
    if (path === "/api/rider/store-credits") return { enabled: false, amount: 15, riders: [] };
    return undefined;
  });
  await page.goto("/rider/rm-cash");
  await expect(page).toHaveURL(/\/rider\/store-credit$/);
  await expect(page.getByText("Store credits aren't available right now.")).toBeVisible();
});
