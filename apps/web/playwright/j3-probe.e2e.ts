import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

test.afterEach(async ({ users }) => { await users.deleteAll(); });

test("probe A: plain", async ({ page, users }) => {
  const host = await users.create({ name: "P Host" });
  const stat: Record<string, number> = {};
  page.on("pageerror", (e) => console.log("PWPAGEERROR", String(e).slice(0, 500)));
  page.on("console", (m) => { if (m.type() === "error") console.log("PWCONSOLE", m.text().slice(0, 500)); });
  page.on("requestfailed", (r) => console.log("PWREQFAIL", r.url().slice(0, 160), r.failure()?.errorText));
  page.on("response", (r) => {
    const k = `${r.status()} ${new URL(r.url()).pathname.split("/").slice(0, 3).join("/")}`;
    stat[k] = (stat[k] || 0) + 1;
  });
  await page.goto(`/${host.username}/30-min`, { waitUntil: "networkidle" });
  await page.waitForTimeout(5000);
  console.log("PWSTAT", JSON.stringify(stat));
  console.log("PWDOC", await page.evaluate(() => `${document.readyState} scripts=${document.scripts.length} next=${!!(window as any).next} nd=${!!(window as any).__NEXT_DATA__} body=${document.body.innerText.slice(0, 200).replace(/\n/g, "|")}`));
  await expect(page.getByTestId("incrementMonth")).toBeVisible();
});
