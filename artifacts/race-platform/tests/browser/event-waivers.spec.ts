import { expect, test, type Page } from "@playwright/test";

const organizer = {
  id: 1, email: "organizer@example.test", name: "Test Organizer", role: "club_organizer",
  clubId: 1, tourCompleted: true, permissions: [],
};
const event = {
  id: 7, clubId: 1, clubName: "Test Club", name: "Test Enduro", date: "2027-05-01", endDate: null, state: "UT",
  location: "Moab", trackName: "Test Track", streetAddress: "1 Test Rd", zip: "84532", status: "draft", raceStyle: "enduro",
  raceClasses: ["Open A", "Open B"], raceClassLimits: { "Open A": 20 }, raceClassSeriesMap: {}, raceClassDetails: {},
  entryFee: null, requireAma: true, requireWaiver: false, requireLiabilityWaiver: false, timingTechnology: "active_transponder",
  purchaseOptions: [{ id: "gate", name: "Gate fee", amount: 10 }], contingencyBrands: ["Test Brand"], registrationCount: 0,
};
const noForms = { clubId: 1, riderAcknowledgement: null, waiverPdfUrl: null, liabilityWaiverText: null, liabilityWaiverPdfUrl: null, liabilityWaiverFields: null, defaultClasses: [], brandContingencies: [], trackName: null };
const bothForms = { ...noForms, riderAcknowledgement: "Ride safe.", liabilityWaiverPdfUrl: "/api/storage/objects/waiver.pdf" };

interface Sent { method: string; path: string; body: any }

async function fakeApi(page: Page, { settings = noForms as Record<string, unknown>, me = organizer as Record<string, unknown>, ev = event as Record<string, unknown>, uploadError = "" } = {}) {
  const sent: Sent[] = [];
  let club = { ...settings };
  await page.route("**/api/**", async route => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    const method = req.method();
    if (pathname === "/api/storage/uploads/file") {
      sent.push({ method, path: pathname, body: null });
      return uploadError
        ? route.fulfill({ status: 415, json: { error: uploadError } })
        : route.fulfill({ json: { objectPath: "/objects/new.pdf" } });
    }
    if (method !== "GET") sent.push({ method, path: pathname, body: req.postDataJSON() });
    if (pathname === "/api/auth/me") return route.fulfill({ json: me });
    if (pathname === "/api/clubs/1/settings") {
      if (method === "PUT") club = { ...club, ...req.postDataJSON() };
      return route.fulfill({ json: club });
    }
    if (pathname === "/api/events/7") return route.fulfill({ json: ev });
    if (pathname.startsWith("/api/stripe/")) return route.fulfill({ json: { connected: false } });
    return route.fulfill({ json: [] });
  });
  return sent;
}

async function openEdit(page: Page, opts?: Parameters<typeof fakeApi>[1]) {
  const sent = await fakeApi(page, opts);
  await page.goto("/events/7");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Event Basics" })).toBeVisible();
  return sent;
}

const step = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Step \\d: ${name}`) }).click();
const ack = (page: Page) => page.getByLabel("Require rider acknowledgement form", { exact: true });
const liability = (page: Page) => page.getByLabel("Require liability waiver e-signature", { exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save Changes" }).click();
const patchOf = (sent: Sent[]) => sent.find(s => s.method === "PATCH" && s.path === "/api/events/7")?.body;
const pdf = { name: "Release form.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };

test("editing: waivers are in plain sight and save from their step, with the rest of the event intact", async ({ page }) => {
  const sent = await openEdit(page, { settings: bothForms });
  await step(page, "Registration & Rules");
  await expect(page.getByRole("heading", { name: "Waivers & Acknowledgements" })).toBeVisible();
  await ack(page).check();
  await liability(page).check();
  await save(page);
  await expect.poll(() => patchOf(sent)).toMatchObject({
    requireWaiver: true, requireLiabilityWaiver: true,
    // Steps that were never opened keep what the event had.
    name: "Test Enduro", date: "2027-05-01", raceStyle: "enduro", requireAma: true, streetAddress: "1 Test Rd", zip: "84532",
    raceClasses: ["Open A", "Open B"], raceClassLimits: { "Open A": 20, "Open B": null },
    purchaseOptions: [{ id: "gate", name: "Gate fee", amount: 10 }], contingencyBrands: ["Test Brand"], timingTechnology: "active_transponder",
  });
});

test("editing: a club with no forms can upload one without leaving the event or losing edits", async ({ page }) => {
  const sent = await openEdit(page);
  await page.getByLabel(/^Event Name/).fill("Renamed Enduro");
  await step(page, "Registration & Rules");
  await expect(liability(page)).toBeDisabled();
  await page.getByLabel("Require liability waiver e-signature PDF").setInputFiles(pdf);
  await expect(liability(page)).toBeChecked();
  expect(sent.find(s => s.method === "PUT")?.body).toEqual({ liabilityWaiverPdfUrl: "/api/storage/objects/new.pdf" });
  await page.getByRole("button", { name: "Type It Instead" }).click();
  await page.getByLabel("Acknowledgement text").fill("Wear a helmet.");
  await page.getByRole("button", { name: "Save Text" }).click();
  await expect(ack(page)).toBeChecked();
  await save(page);
  await expect.poll(() => patchOf(sent)).toMatchObject({ name: "Renamed Enduro", requireWaiver: true, requireLiabilityWaiver: true });
});

test("editing: a failed upload says why and doesn't require the waiver", async ({ page }) => {
  const sent = await openEdit(page, { uploadError: "That file can't be used." });
  await step(page, "Registration & Rules");
  await page.getByLabel("Require liability waiver e-signature PDF").setInputFiles(pdf);
  await expect(page.getByRole("alert").filter({ hasText: "That file can't be used." })).toBeVisible();
  await expect(liability(page)).not.toBeChecked();
  expect(sent.some(s => s.method === "PUT")).toBe(false);
});

test("editing: a required form that was removed can be unchecked", async ({ page }) => {
  await openEdit(page, { ev: { ...event, requireLiabilityWaiver: true } });
  await step(page, "Registration & Rules");
  await expect(page.getByText("The club's form was removed.", { exact: false })).toBeVisible();
  await liability(page).uncheck();
  await expect(liability(page)).toBeDisabled();
});

test("editing: every step opens, Next and Back walk them, and a mistake opens its own step", async ({ page }) => {
  const sent = await openEdit(page);
  for (const name of ["Registration & Rules", "Classes & Series", "Fees & Add-Ons", "Timing & Check-In"]) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    // Nothing spills sideways, and the page itself doesn't scroll past its end.
    const spill = await page.evaluate(() => {
      const d = document.documentElement, form = document.querySelector("form")!;
      return [d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth, form.scrollWidth - form.clientWidth];
    });
    expect(spill.every(n => n <= 1), `${name}: ${spill}`).toBe(true);
  }
  await expect(page.getByRole("button", { name: "Next", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fees & Add-Ons" })).toBeVisible();
  await step(page, "Event Basics");
  await page.getByLabel(/^Event Name/).fill("");
  await step(page, "Timing & Check-In");
  await save(page);
  await expect(page.getByRole("heading", { name: "Event Basics" })).toBeVisible();
  await expect(page.getByText("Name is required")).toBeVisible();
  expect(patchOf(sent)).toBeUndefined();
});

test("editing: staff can require the club's forms but not add one", async ({ page }) => {
  await openEdit(page, { me: { ...organizer, role: "staff", permissions: ["events"] }, settings: { ...noForms, riderAcknowledgement: "Ride safe." } });
  await step(page, "Registration & Rules");
  await expect(ack(page)).toBeEnabled();
  await expect(liability(page)).toBeDisabled();
  await expect(page.getByText("Ask your club's organizer to add it.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload PDF" })).toHaveCount(0);
});

test("creating: waivers can be uploaded and required in the Registration step", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/events");
  await page.getByRole("button", { name: "Create Event" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Event Name/).fill("New Enduro");
  await dialog.getByLabel(/^Race Date/).fill("2027-06-05");
  await dialog.getByLabel(/^Track Name/).fill("Test Track");
  await dialog.getByLabel(/^Street Address/).fill("1 Test Rd");
  await dialog.getByLabel(/^ZIP/).fill("84532");
  await dialog.getByLabel(/^City/).fill("Moab");
  await dialog.getByRole("combobox").filter({ hasText: /state/i }).click();
  await page.getByRole("option", { name: /Utah|UT/ }).first().click();
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Waivers & Acknowledgements" })).toBeVisible();
  await page.getByLabel("Require rider acknowledgement form PDF").setInputFiles(pdf);
  await expect(ack(page)).toBeChecked();
  await page.getByLabel("Require liability waiver e-signature PDF").setInputFiles(pdf);
  await expect(liability(page)).toBeChecked();
  for (let i = 0; i < 4; i++) await dialog.getByRole("button", { name: /^(Next|Review)$/ }).click();
  await dialog.getByRole("button", { name: "Create Event" }).click();
  await expect.poll(() => sent.find(s => s.method === "POST" && s.path === "/api/events")?.body)
    .toMatchObject({ name: "New Enduro", requireWaiver: true, requireLiabilityWaiver: true });
});
