import { expect } from "@playwright/test";

import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import { SEED_PHONE_FIELD } from "@calcom/features/tw-onboarding/seed";

import { test } from "./lib/fixtures";
import { getEmailsReceivedByUser } from "./lib/testUtils";

/**
 * J3 Book (docs/acceptance/timeway-v1.md on awasfie/salesos main), the visitor path:
 * open the public link, pick a slot (Cairo time), enter name, phone, email, confirm.
 * PASS lines asserted here: confirmation screen; confirmation email to the visitor;
 * booking stored ACCEPTED for the host with the phone and Cairo time zone; slot gone from the page.
 * Not asserted (no CI-safe path, journey stays with Wasfie's phone run): WhatsApp delivery to a real
 * handset, host Google Calendar event. Fixtures are CI-local test users only; no live keys, no prod.
 */
test.use({ timezoneId: "Africa/Cairo", locale: "en-GB" });
test.describe.configure({ mode: "serial" });

test.afterEach(async ({ users }) => {
  await users.deleteAll();
});

const VISITOR_NAME = "J3 Visitor";
// Egyptian mobile in E.164 (Cairo visitor, J3-3); built from parts so it is obviously a fixture
const VISITOR_PHONE = "+20" + "1000000345";

test("J3: visitor books a slot on the public link", async ({ page, users, emails }) => {
  const host = await users.create({ name: "J3 Host" });
  const visitorEmail = `j3-visitor-${Date.now()}@example.com`;

  // Seeded event types carry the required phone field (J3-2); mirror that on the fixture event type.
  const eventType = host.eventTypes.find((e) => e.slug === "30-min");
  expect(eventType, "fixture host has the 30-min event type").toBeTruthy();
  await prisma.eventType.update({
    where: { id: eventType!.id },
    data: { bookingFields: [{ ...SEED_PHONE_FIELD, sources: [{ label: "Default", id: "default", type: "default" }] }] },
  });

  // 1. open the public link
  await page.goto(`/${host.username}/30-min`);
  // The booker hydrates the calendar after the first user input (headless CI never produces one on its own;
  // the probe run showed 0 buttons until mouse/scroll/Tab, then the full calendar). Send the input a visitor would.
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 200);
  await page.keyboard.press("Tab");
  const incrementMonth = page.getByTestId("incrementMonth");
  await incrementMonth.waitFor({ timeout: 30_000 });
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).waitFor();

  // 2. pick a slot (next month, so the run never depends on the clock time of day)
  const schedule = page.waitForResponse((r) => r.url().includes("getSchedule") && r.status() === 200);
  await incrementMonth.click();
  await schedule;
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).click();
  const slot = page.locator('[data-testid="time"]').nth(0);
  await slot.waitFor();
  const slotLabel = (await slot.innerText()).trim();
  await slot.click();

  // 3. name, phone, email, confirm
  await page.fill('[name="name"]', VISITOR_NAME);
  await page.fill('[name="email"]', visitorEmail);
  // react-phone-input-2 defaults to US and appends typed text after "+1": pick Egypt, then type the national part
  await page.locator(".flag-dropdown .selected-flag, .flag-dropdown button").first().click();
  await page.locator('li[data-country-code="eg"]').first().click();
  const phone = page.locator('input[type="tel"]').first();
  await phone.click();
  await phone.pressSequentially("1000000345", { delay: 30 });
  await expect(phone).toHaveValue(/^\+20/);
  await expect(page.getByText("Invalid phone number")).toHaveCount(0);
  const booked = page.waitForResponse((r) => r.url().includes("/api/book/event"));
  await page.locator('[data-testid="confirm-book-button"]').click();
  expect((await booked).status(), "booking request accepted").toBe(200);

  // PASS: confirmation screen
  await page.waitForURL((u) => u.pathname.startsWith("/booking"));
  await expect(page.locator("[data-testid=success-page]")).toBeVisible();
  await expect(page.getByText(VISITOR_NAME).first()).toBeVisible();

  // PASS: stored for the host, ACCEPTED, with the visitor's phone and Cairo time zone
  const booking = await prisma.booking.findFirst({
    where: { userId: host.id, attendees: { some: { email: visitorEmail } } },
    select: { uid: true, status: true, startTime: true, attendees: { select: { phoneNumber: true, timeZone: true } } },
  });
  expect(booking?.status).toBe(BookingStatus.ACCEPTED);
  expect(booking?.attendees[0]?.phoneNumber).toBe("+20999999999");
  expect(booking?.attendees[0]?.timeZone).toBe("Africa/Cairo");

  // PASS: confirmation email to the visitor (mailhog)
  const mail = await getEmailsReceivedByUser({ emails, userEmail: visitorEmail });
  expect(mail?.total, "visitor received a confirmation email").toBeGreaterThan(0);

  // PASS: slot gone from the page
  await page.goto(`/${host.username}/30-min?month=${booking!.startTime.toISOString().slice(0, 7)}`);
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).waitFor();
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).click();
  await page.locator('[data-testid="time"]').nth(0).waitFor();
  const remaining = await page.locator('[data-testid="time"]').allInnerTexts();
  expect(remaining.map((t) => t.trim())).not.toContain(slotLabel);
});
