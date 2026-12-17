import { expect } from "@playwright/test";

import { test } from "./lib/fixtures";

/**
 * J2 Arabic app UI (journey definition recorded on card t_f20e9aa4; docs/acceptance/timeway-v1.md on awasfie/salesos main).
 * Journey: a logged-in QA user opens the app with locale ar.
 * PASS lines asserted here: html lang=ar dir=rtl; main nav and /event-types strings are Arabic;
 * one booking page renders RTL without horizontal layout overflow.
 * Fixtures are CI-local test users only; no live keys, no prod writes.
 */
test.use({ locale: "ar" });

// Arabic strings from packages/i18n/locales/ar/common.json
const AR = {
  eventTypes: "أنواع الحدث",
  bookings: "عمليات الحجز",
  availability: "الأوقات المتاحة",
  workflows: "سير العمل",
};

test.afterEach(async ({ users }) => {
  await users.deleteAll();
});

test("J2: logged-in QA user sees the app in Arabic, RTL, no overflow on a booking page", async ({ page, users }) => {
  const user = await users.create({ locale: "ar", name: "J2 QA" });
  await user.apiLogin();

  // 1. app route under /ar
  const res = await page.goto("/ar/event-types");
  expect(res?.status()).not.toBe(404);
  await page.locator("html[lang=ar]").waitFor({ state: "attached" });
  await page.locator("html[dir=rtl]").waitFor({ state: "attached" });

  // 2. main nav strings are Arabic
  for (const [href, text] of [
    ["/event-types", AR.eventTypes],
    ["/bookings/upcoming", AR.bookings],
    ["/availability", AR.availability],
    ["/workflows", AR.workflows],
  ]) {
    await expect(page.locator(`a[href$="${href}"]`).filter({ hasText: text }).first(), `nav ${href}`).toBeVisible();
  }
  await expect(page.getByText("Bookings", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Availability", { exact: true })).toHaveCount(0);

  // 3. /event-types page strings are Arabic
  await expect(page.getByRole("heading", { name: AR.eventTypes }).first()).toBeVisible();
  await expect(page.getByText("Event types", { exact: true })).toHaveCount(0);

  // 4. one booking page: RTL, no horizontal overflow
  await page.goto(`/ar/${user.username}/30-min`);
  await page.locator("html[dir=rtl]").waitFor({ state: "attached" });
  // The booker hydrates after the first user input in headless CI (see J3); send the input a visitor would.
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 200);
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("booker-container")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("incrementMonth").waitFor({ timeout: 30_000 });
  const overflow = await page.evaluate(() => ({
    dir: getComputedStyle(document.documentElement).direction,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.dir).toBe("rtl");
  expect(overflow.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(overflow.clientWidth);
});
