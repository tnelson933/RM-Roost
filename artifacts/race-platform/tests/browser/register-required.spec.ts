import { expect, test } from "@playwright/test";

const event = {
  id: 9, clubId: 1, name: "Browser Test Enduro", date: "2030-06-01", status: "registration_open", state: "UT", clubName: "Test Club",
  raceClasses: ["Open A"], classDetails: null, paymentEnabled: false, purchaseOptions: [], contingencyBrands: null,
  requireAma: false, requireClubId: false, requireWaiver: false, requireLiabilityWaiver: false, requireTransponder: false,
  transponderRentalEnabled: false, rfidStickerFee: null, groupRace: false, raceStyle: "enduro",
};

test("date of birth formats itself while typing; address and emergency contact are required", async ({ page }) => {
  const sent: Array<Record<string, unknown>> = [];
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/public/events/9/register-info") return route.fulfill({ json: event });
    if (pathname === "/api/public/events/9/register") {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: { registrationId: 1, riderName: "Test Rider", eventName: event.name, raceClasses: ["Open A"], amountPaid: null } });
    }
    if (pathname.endsWith("/auth/me") || pathname.startsWith("/api/rider")) return route.fulfill({ status: 401, json: { error: "Not signed in" } });
    if (pathname === "/api/public/riders/lookup") return route.fulfill({ json: { riders: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto("/register/9");
  await page.getByLabel(/^Email/).first().fill("rider@example.test");
  await page.getByLabel(/First name/i).first().fill("Test");
  await page.getByLabel(/Last name/i).first().fill("Rider");
  const dob = page.getByLabel(/Date of Birth/);
  const next = page.getByRole("button", { name: /^(Next|Continue)/ });

  await dob.pressSequentially("052120");
  await expect(dob).toHaveValue("05/21/20");
  await next.click();
  await expect(page.getByText("Enter the date of birth as MM/DD/YYYY, like 05/21/2008.")).toBeVisible();

  for (let i = 0; i < 8; i++) await dob.press("End").then(() => dob.press("Backspace"));
  await expect(dob).toHaveValue("");
  await dob.pressSequentially("05212008");
  await expect(dob).toHaveValue("05/21/2008");
  await expect(page.getByText("Enter the date of birth as MM/DD/YYYY, like 05/21/2008.")).toBeHidden();

  await next.click();

  // Address and emergency contact: nothing moves on until every one is filled in.
  await expect(page.getByText("Emergency Contact", { exact: true })).toBeVisible();
  await next.click();
  for (const message of ["Enter a street address.", "Enter a city.", "Choose a state.", "Enter a ZIP code.", "Enter an emergency contact's name.", "Enter an emergency contact's phone number."]) {
    await expect(page.getByText(message)).toBeVisible();
  }
  await page.getByLabel(/^Street Address/).fill("1 Track Rd");
  await page.getByLabel(/^City/).fill("Calgary");
  await page.getByLabel(/^State/).click();
  await page.getByPlaceholder("Type state name or code…").fill("Alberta");
  await page.getByRole("option", { name: /Alberta/ }).click();
  await page.getByLabel(/^ZIP/).fill("T2P 1J9");
  await page.getByLabel(/^Contact Name/).fill("Test Contact");
  await page.getByLabel(/^Contact Phone/).fill("801-555-0100");
  await next.click();

  await page.getByText("Open A").first().click();
  await next.click();
  const submit = page.getByRole("button", { name: "Submit Registration" });
  await next.or(submit).first().waitFor();
  while (!(await submit.isVisible())) { await next.click(); await page.waitForTimeout(200); }
  await page.waitForTimeout(1500); // the review ignores taps in its first moment
  await submit.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].dateOfBirth).toBe("2008-05-21");
  expect(sent[0]).toMatchObject({ streetAddress: "1 Track Rd", city: "Calgary", homeState: "AB", zip: "T2P 1J9", emergencyContact: "Test Contact", emergencyPhone: "801-555-0100" });
});

test("store credit is optional, starts unticked, and asks a child's parent", async ({ page }) => {
  const sent: Array<Record<string, unknown>> = [];
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/public/events/9/register-info") return route.fulfill({ json: event });
    if (pathname === "/api/public/store-credit") return route.fulfill({ json: { enabled: true, amount: 15 } });
    if (pathname === "/api/public/events/9/register") {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: { registrationId: 1, riderName: "Test Rider", eventName: event.name, raceClasses: ["Open A"], amountPaid: null } });
    }
    if (pathname.endsWith("/auth/me") || pathname.startsWith("/api/rider")) return route.fulfill({ status: 401, json: { error: "Not signed in" } });
    if (pathname === "/api/public/riders/lookup") return route.fulfill({ json: { riders: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto("/register/9");
  await page.getByLabel(/^Email/).first().fill("parent@example.test");
  await page.getByLabel(/First name/i).first().fill("Test");
  await page.getByLabel(/Last name/i).first().fill("Rider");
  await page.getByLabel(/Date of Birth/).pressSequentially("05212016");
  const next = page.getByRole("button", { name: /^(Next|Continue)/ });
  await next.click();
  await page.getByLabel(/^Street Address/).fill("1 Track Rd");
  await page.getByLabel(/^City/).fill("Payson");
  await page.getByLabel(/^State/).click();
  await page.getByPlaceholder("Type state name or code…").fill("Utah");
  await page.getByRole("option", { name: /Utah/ }).click();
  await page.getByLabel(/^ZIP/).fill("84651");
  await page.getByLabel(/^Contact Name/).fill("Test Contact");
  await page.getByLabel(/^Contact Phone/).fill("801-555-0100");
  const box = page.getByRole("checkbox", { name: /\$15\.00 store credit for racing \(optional\)/ });
  await expect(box).not.toBeChecked();
  await expect(page.getByText(/I'm the parent or legal guardian of Test Rider/)).toBeVisible();
  await box.click();
  await next.click();
  await page.getByText("Open A").first().click();
  await next.click();
  const submit = page.getByRole("button", { name: "Submit Registration" });
  await next.or(submit).first().waitFor();
  while (!(await submit.isVisible())) { await next.click(); await page.waitForTimeout(200); }
  await expect(page.getByText("Yes, share my details with the store")).toBeVisible();
  await page.waitForTimeout(1500);
  await submit.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ storeCreditConsent: true, storeCreditGuardian: true });
});
