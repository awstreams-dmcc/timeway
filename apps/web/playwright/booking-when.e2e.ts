import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

// TW-BOOKING-WHEN (t_aab1cd34): the booker "When" step in EN (LTR) and AR (RTL).
// Uses the month-nav hooks (decrementMonth / selected-month-label / incrementMonth, t_ef4218f0)
// and checks that slot labels, the timezone label and the selected-slot summary all agree
// with the slot instant (data-time) rendered in the booker's timezone.
test.describe.configure({ mode: "parallel" });

test.afterEach(({ users }) => users.deleteAll());

const TZ = "Asia/Dubai";
const hhmm = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso)
  );

for (const { locale, dir, minutes } of [
  { locale: "en", dir: "ltr", minutes: "30m" },
  { locale: "ar", dir: "rtl", minutes: "30 دقيقة" },
]) {
  test.describe(`booker When step (${locale})`, () => {
    test.use({ locale, timezoneId: TZ });

    test("month nav, slot times, timezone label and selected-slot summary", async ({ page, users }) => {
      const user = await users.create({ locale });
      await page.goto(`/${user.username}/30-min`);
      await page.locator(`html[dir=${dir}]`).waitFor({ state: "attached" });

      // Timezone label shows the browser timezone.
      await expect(page.getByTestId("event-meta-current-timezone")).toContainText(TZ);

      // Month nav: the buttons are mirrored in RTL (previous sits on the right).
      const prev = page.getByTestId("decrementMonth");
      const next = page.getByTestId("incrementMonth");
      const label = page.getByTestId("selected-month-label");
      await expect(next).toBeVisible();
      const prevBox = await prev.boundingBox();
      const nextBox = await next.boundingBox();
      expect(prevBox && nextBox).toBeTruthy();
      if (dir === "rtl") expect(prevBox!.x).toBeGreaterThan(nextBox!.x);
      else expect(prevBox!.x).toBeLessThan(nextBox!.x);

      const before = await label.textContent();
      const schedule = page.waitForResponse((r) => r.url().includes("getSchedule") && r.status() === 200);
      await next.click();
      await schedule;
      await expect(label).not.toHaveText(before ?? "");
      if (locale === "ar") await expect(label).toHaveText(/[\u0600-\u06FF]/);

      await page.locator('[data-testid="day"][data-disabled="false"]').first().click();

      // Force 24h so expected labels are locale-independent.
      await page.getByTestId("toggle-group-item-HH:mm").click();
      const slots = page.locator('[data-testid="time"]');
      await expect(slots.first()).toBeVisible();
      const pairs = await slots.evaluateAll((els) =>
        els.slice(0, 6).map((e) => ({ iso: e.getAttribute("data-time") ?? "", text: e.textContent ?? "" }))
      );
      expect(pairs.length).toBeGreaterThan(0);
      for (const { iso, text } of pairs) {
        expect(iso).not.toBe("");
        expect(text).toContain(hhmm(iso));
      }

      // Selecting a slot shows the When summary with the same start/end in the booker timezone.
      const first = pairs[0];
      await slots.first().click();
      const when = page.getByTestId("event-meta-when");
      await expect(when).toBeVisible();
      await expect(when).toContainText(hhmm(first.iso));
      await expect(when).toContainText(hhmm(new Date(new Date(first.iso).getTime() + 30 * 60_000).toISOString()));
      await expect(page.getByTestId("event-meta")).toContainText(minutes);
      await expect(page.getByTestId("event-meta")).toContainText(TZ);
    });
  });
}
