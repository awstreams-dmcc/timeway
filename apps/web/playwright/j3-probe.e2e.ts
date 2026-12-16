import { expect } from "@playwright/test";
import { prisma } from "@calcom/prisma";
import { SEED_PHONE_FIELD } from "@calcom/features/tw-onboarding/seed";
import { test } from "./lib/fixtures";

test.afterEach(async ({ users }) => { await users.deleteAll(); });

test("probe A: plain", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  await page.goto(`/${host.username}/30-min`);
  await expect(page.getByTestId("incrementMonth")).toBeVisible();
});
test("probe B: phone field", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  const et = host.eventTypes.find((e) => e.slug === "30-min")!;
  await prisma.eventType.update({ where: { id: et.id }, data: { bookingFields: [{ ...SEED_PHONE_FIELD, sources: [{ label: "Default", id: "default", type: "default" }] }] } });
  await page.goto(`/${host.username}/30-min`);
  await expect(page.getByTestId("incrementMonth")).toBeVisible();
});
