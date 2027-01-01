import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";
import { selectFirstAvailableTimeSlotNextMonth } from "./lib/testUtils";

// TW-BOOKING-PAGE (t_bdac5e46), UX.5.7: the confirm button reads "Confirm this time" / «تأكيد هذا الموعد»,
// carries the Seafoam accent with Ink text, and a booking made through it lands on the success page.
test.describe.configure({ mode: "parallel" });
test.afterEach(({ users }) => users.deleteAll());

for (const { locale, label } of [
  { locale: "en", label: "Confirm this time" },
  { locale: "ar", label: "تأكيد هذا الموعد" },
]) {
  test.describe(`booking page confirm (${locale})`, () => {
    test.use({ locale });
    test(`confirm button label, accent, booking end to end`, async ({ page, users }) => {
      const user = await users.create({ locale });
      await page.goto(`/${user.username}/30-min`);
      await selectFirstAvailableTimeSlotNextMonth(page);
      const btn = page.locator('[data-testid="confirm-book-button"]');
      await expect(btn).toHaveText(label);
      const bg = await btn.evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(bg).toBe("rgb(121, 187, 174)"); // Seafoam #79BBAE
      await page.fill('[name="name"]', "QA Booker");
      await page.fill('[name="email"]', `qa-booker-${locale}-${Date.now()}@example.com`);
      const res = page.waitForResponse((r) => r.url().includes("/api/book/event") && r.status() === 200);
      await btn.click();
      const body = await (await res).json();
      console.log(`BOOKING_ID ${locale} id=${body.id} uid=${body.uid}`);
      await page.waitForURL((u) => u.pathname.startsWith("/booking"));
      await expect(page.locator("[data-testid=success-page]")).toBeVisible();
    });
  });
}
