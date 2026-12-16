import { expect } from "@playwright/test";
import { prisma } from "@calcom/prisma";
import { SEED_PHONE_FIELD } from "@calcom/features/tw-onboarding/seed";
import { test } from "./lib/fixtures";

test.afterEach(async ({ users }) => { await users.deleteAll(); });

test("probe A: plain", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("PWCONSOLE", m.type(), m.text().slice(0, 400)); });
  page.on("pageerror", (e) => console.log("PWPAGEERROR", String(e).slice(0, 400)));
  page.on("requestfailed", (r) => console.log("PWREQFAIL", r.url().slice(0, 200), r.failure()?.errorText));
  page.on("response", (r) => { if (r.status() >= 400) console.log("PWHTTP", r.status(), r.url().slice(0, 200)); });
  await page.goto(`/${host.username}/30-min`);
  await page.waitForTimeout(8000);
  console.log("PWHTML", (await page.content()).length, (await page.locator("button").count()));
  await expect(page.getByTestId("incrementMonth")).toBeVisible();
});
test("probe B: phone field", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  const et = host.eventTypes.find((e) => e.slug === "30-min")!;
  await prisma.eventType.update({ where: { id: et.id }, data: { bookingFields: [{ ...SEED_PHONE_FIELD, sources: [{ label: "Default", id: "default", type: "default" }] }] } });
  await page.goto(`/${host.username}/30-min`);
  await expect(page.getByTestId("incrementMonth")).toBeVisible();
});
