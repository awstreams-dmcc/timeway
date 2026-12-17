import { JSDOM } from "jsdom";
import { expect } from "@playwright/test";

import prisma from "@calcom/prisma";

import { test } from "./lib/fixtures";
import { getEmailsReceivedByUser } from "./lib/testUtils";

/**
 * J1 Sign-up / onboarding (decision recorded on card t_631caaf9): a new visitor signs up on /signup with a fresh
 * address, verifies the email, lands on onboarding, completes it and reaches /event-types.
 * PASS lines asserted: 1. sign-up submits and the check-your-inbox screen shows; 2. the verification email arrives and its
 * link signs the visitor in on getting-started; 3. onboarding (plan, name, calendar) completes and the URL is
 * /event-types; 4. the user row exists, verified, name saved, completedOnboarding true; cleanup deletes the user.
 * Fixtures: CI-local test address @example.com, local mailhog, CI database. No live keys, no prod writes.
 */
test.describe.configure({ mode: "serial" });

test.describe("J1 sign-up / onboarding", () => {
  let verificationWasEnabled: boolean | undefined;

  test.beforeAll(async () => {
    const flag = await prisma.feature.findUnique({ where: { slug: "email-verification" } });
    verificationWasEnabled = flag?.enabled;
    await prisma.feature.update({ where: { slug: "email-verification" }, data: { enabled: true } });
  });

  test.afterAll(async () => {
    if (verificationWasEnabled !== undefined) {
      await prisma.feature.update({
        where: { slug: "email-verification" },
        data: { enabled: verificationWasEnabled },
      });
    }
  });

  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("new visitor signs up, verifies, completes onboarding and reaches /event-types", async ({
    page,
    users,
    emails,
  }) => {
    const visitor = users.buildForSignup({
      email: users.trackEmail({ username: "j1-visitor", domain: "example.com" }),
      username: `j1-visitor-${Date.now()}`,
      password: "Password99!",
    });

    // 1. sign up
    await page.goto("/signup");
    await expect(page.locator("text=Create your account")).toBeVisible();
    await page.getByTestId("continue-with-email-button").click();
    await page.locator('input[name="username"]').fill(visitor.username);
    await page.locator('input[name="email"]').fill(visitor.email);
    await page.locator('input[name="password"]').fill(visitor.password);
    await page.getByTestId("signup-submit-button").click();
    await page.waitForURL((u) => u.pathname.includes("/auth/check-inbox"));
    // register the new row with the fixture so cleanup deletes it
    await users.set(visitor.email);

    // 2. the verification email carries a link that signs the visitor in
    const received = await getEmailsReceivedByUser({ emails, userEmail: visitor.email });
    expect(received?.total, "one verification email").toBe(1);
    const href = new JSDOM(received?.items[0].html ?? "").window.document
      .querySelector('a[href*="/api/auth/verify-email?token="]')
      ?.getAttribute("href");
    expect(href, "verification email carries the verify link").toBeTruthy();
    await page.goto(href as string);
    await page.waitForURL(/\/onboarding\/getting-started/);

    // 3. onboarding: plan, personal settings, calendar
    await page.getByTestId("onboarding-continue-btn").click();
    await page.waitForURL(/\/onboarding\/personal\/settings/);
    await page.locator('input[name="name"]').fill("J1 Visitor");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/\/onboarding\/personal\/calendar/);
    await page.getByTestId("onboarding-continue-btn").click();
    await page.waitForURL("**/event-types**");
    expect(new URL(page.url()).pathname).toBe("/event-types");

    // 4. the user row
    const row = await prisma.user.findUnique({ where: { email: visitor.email } });
    expect(row, "user row exists").not.toBeNull();
    expect(row?.emailVerified).not.toBeNull();
    expect(row?.name).toBe("J1 Visitor");
    expect(row?.completedOnboarding).toBe(true);
  });
});
