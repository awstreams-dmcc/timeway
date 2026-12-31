import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { IS_MAILHOG_ENABLED } from "@calcom/lib/constants";

import { test } from "./lib/fixtures";
import {
  bookTimeSlot,
  getEmailsReceivedByUser,
  selectFirstAvailableTimeSlotNextMonth,
  testName,
} from "./lib/testUtils";

// R1-TW-AREN-d: customer-route AR (RTL) / EN (LTR) suite. Route set is the one fixed on t_8692f8ed.
test.describe.configure({ mode: "parallel" });

const LOCALES = [
  { locale: "en-US", lang: "en", dir: "ltr" },
  { locale: "ar", lang: "ar", dir: "rtl" },
] as const;

const localesDir = path.join(__dirname, "../../../packages/i18n/locales");
const readLocale = (l: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(localesDir, l, "common.json"), "utf8"));
const en = readLocale("en");
const ar = readLocale("ar");

// Multi-word English values that ar translates differently: seeing one in the ar run is a leak.
// Brand/format values (placeholders, digits, same-in-ar) are excluded.
const ENGLISH_SAMPLE = Object.keys(en)
  .filter((k) => {
    const v = en[k];
    return (
      typeof v === "string" &&
      ar[k] !== undefined &&
      ar[k] !== v &&
      /^[A-Za-z][A-Za-z' ,.!?-]{9,60}$/.test(v) &&
      v.trim().split(/\s+/).length >= 2
    );
  })
  .map((k) => en[k]);

const RAW_KEY = /^[a-z0-9]+(?:_[a-z0-9]+)+$/;
const ARABIC = /[\u0600-\u06FF]/;

async function textNodes(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const t = (n.textContent ?? "").trim();
      if (t) out.push(t);
    }
    return out;
  });
}

async function checkRoute(
  page: Page,
  url: string,
  l: (typeof LOCALES)[number],
  testInfo: { outputPath: (n: string) => string },
  ignore: string[] = []
) {
  const res = await page.goto(url);
  expect(res?.status(), `${url} status`).toBeLessThan(500);
  await page.waitForLoadState("domcontentloaded");
  await page.waitForLoadState("networkidle").catch(() => undefined);

  await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${l.lang}`, "i"));
  await expect(page.locator("html")).toHaveAttribute("dir", l.dir);

  const nodes = (await textNodes(page)).filter((t) => !ignore.some((i) => t.includes(i)));
  const raw = nodes.filter((t) => RAW_KEY.test(t));
  expect(raw, `raw i18n keys on ${url} (${l.locale})`).toEqual([]);

  const body = nodes.join("\n");
  if (l.lang === "ar") {
    const leaks = ENGLISH_SAMPLE.filter((s) => nodes.some((t) => t === s || t.includes(s)));
    expect(leaks, `English leaked into ar on ${url}`).toEqual([]);
  } else {
    expect(ARABIC.test(body), `Arabic in en run on ${url}`).toBe(false);
  }

  const safe = url.replace(/[^a-z0-9]+/gi, "_").slice(0, 80);
  await page.screenshot({ path: testInfo.outputPath(`${l.lang}-${safe}.png`), fullPage: true });
}

for (const l of LOCALES) {
  test.describe(`customer routes (${l.locale})`, () => {
    test.use({ locale: l.locale });

    test(`public routes ${l.lang}`, async ({ page }, testInfo) => {
      for (const url of [
        "/privacy",
        "/terms",
        "/auth/login",
        "/auth/forgot-password",
        "/auth/verify-email",
        "/auth/error",
        "/signup",
        "/video/no-meeting-found",
        "/booking/dry-run-successful",
        "/this-route-does-not-exist-tw-aren-d/not-found",
      ]) {
        await test.step(url, () => checkRoute(page, url, l, testInfo));
      }
    });

    test(`seeded routes ${l.lang}`, async ({ page, users, bookings, prisma }, testInfo) => {
      const user = await users.create(
        { name: "TW Aren User" },
        { hasTeam: true, teamEventSlug: "aren-team-event", teamEventTitle: "Aren Team Event" }
      );
      const eventType = await user.getFirstEventAsOwner();
      const team = await user.getFirstTeamMembership();
      const teamEvent = await prisma.eventType.findFirstOrThrow({
        where: { teamId: team.team.id },
        select: { slug: true },
      });
      const privateLink = randomBytes(8).toString("hex");
      await prisma.eventType.update({
        where: { id: eventType.id },
        data: { hashedLink: { create: [{ link: privateLink }] } },
      });
      const booking = await bookings.create(user.id, user.username, eventType.id);
      const paid = await bookings.create(user.id, user.username, eventType.id, { paid: true });

      const ignore = [user.username ?? "", user.name ?? "", "Aren Team Event", eventType.title ?? ""].filter(
        Boolean
      );
      const routes = [
        `/${user.username}`,
        `/${user.username}/${eventType.slug}`,
        `/team/${team.team.slug}/${teamEvent.slug}`,
        `/d/${privateLink}/${eventType.slug}`,
        `/booking/${booking.uid}`,
        `/booking-successful/${booking.uid}`,
        `/reschedule/${booking.uid}`,
        `/payment/${paid.uid}`,
        `/video/${booking.uid}`,
        `/video/meeting-ended/${booking.uid}`,
        `/video/meeting-not-started/${booking.uid}`,
      ];
      for (const url of routes) {
        await test.step(url.replace(booking.uid, ":uid"), () => checkRoute(page, url, l, testInfo, ignore));
      }
    });
  });
}

test.describe("AR end-to-end booking", () => {
  test.use({ locale: "ar" });

  test("book through the public page in ar; success page and email are ar + rtl", async ({
    page,
    users,
    emails,
  }, testInfo) => {
    const user = await users.create({ name: "TW Aren Booker" });
    const eventType = await user.getFirstEventAsOwner();
    const bookerEmail = `aren-${Date.now()}-${randomBytes(4).toString("hex")}@example.com`;

    await page.goto(`/${user.username}/${eventType.slug}`);
    await expect(page.locator("html")).toHaveAttribute("lang", /^ar/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    await selectFirstAvailableTimeSlotNextMonth(page);
    await bookTimeSlot(page, { name: testName, email: bookerEmail });

    await page.waitForURL((url) => url.pathname.startsWith("/booking/"));
    await expect(page.getByTestId("success-page")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", /^ar/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const nodes = await textNodes(page);
    expect(nodes.filter((t) => RAW_KEY.test(t))).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("ar-booking-success.png"), fullPage: true });

    test.skip(!IS_MAILHOG_ENABLED, "mail fixture needs MailHog; page assertions above already ran");
    const received = await getEmailsReceivedByUser({ emails, userEmail: bookerEmail });
    expect(received?.total, "booker email received").toBeGreaterThan(0);
    const html = JSON.stringify(received?.items[0]?.html ?? received?.items[0]?.Content ?? received?.items[0]);
    // the MIME body is quoted-printable: "=" arrives as "=3D"
    expect(html).toMatch(/lang=(3D)?\\*"ar/);
    expect(html).toMatch(/dir=(3D)?\\*"rtl/);
  });
});
