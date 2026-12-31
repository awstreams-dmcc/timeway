import prisma from "@calcom/prisma";
import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

test.describe.configure({ mode: "parallel" });

test.afterEach(({ users }) => users.deleteAll());

// Cal Video (daily-video) is disabled by default (#479), so it no longer appears on the installed
// conferencing page. Jitsi is installed without keys, so the test installs it for the user and
// highlights that card instead.
const APP_SLUG = "jitsi";

test.describe("AppListCard", async () => {
  test("should remove the highlight from the URL", async ({ page, users }) => {
    const user = await users.create({});
    await user.apiLogin();

    const app = await prisma.app.findUnique({ where: { slug: APP_SLUG }, select: { enabled: true } });
    if (app && !app.enabled) {
      await prisma.app.update({ where: { slug: APP_SLUG }, data: { enabled: true } });
    }
    await prisma.credential.create({
      data: { type: "jitsi_video", appId: APP_SLUG, userId: user.id, key: {} },
    });

    await page.goto(`/apps/installed/conferencing?hl=${APP_SLUG}`);
    await page.waitForLoadState();

    // The card is highlighted while ?hl= is present, and the highlight and param both go away after the timeout.
    const highlighted = page.locator("div.bg-yellow-100");
    await expect(highlighted).toHaveCount(1);
    await expect(highlighted).toContainText("Jitsi");
    await expect(page).toHaveURL(new RegExp(`hl=${APP_SLUG}`));

    await page.waitForURL("/apps/installed/conferencing");
    await expect(highlighted).toHaveCount(0);
  });
});
