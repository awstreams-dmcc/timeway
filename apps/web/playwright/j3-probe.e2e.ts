import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

test.afterEach(async ({ users }) => { await users.deleteAll(); });

test("probe A: plain", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  page.on("pageerror", (e) => console.log("PWPAGEERROR", String(e).slice(0, 500)));
  page.on("console", (m) => console.log("PWCONSOLE", m.type(), m.text().slice(0, 300)));
  page.on("request", (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith("/_next/static")) console.log("PWREQ", r.method(), u.pathname.slice(0, 80)); });
  await page.goto(`/${host.username}/30-min`);
  await page.waitForTimeout(4000);
  console.log("PWBTN0", await page.locator("button").count(), await page.locator("[aria-busy]").count());
  await page.mouse.move(200, 300); await page.mouse.wheel(0, 300); await page.keyboard.press("Tab");
  await page.waitForTimeout(6000);
  console.log("PWBTN1", await page.locator("button").count(), await page.locator("[aria-busy]").count());
  console.log("PWHTML", (await page.locator("main").innerHTML()).slice(0, 1500));
  await expect(page.getByTestId("incrementMonth")).toBeVisible({ timeout: 3000 });
});
