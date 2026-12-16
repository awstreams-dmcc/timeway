/**
 * J9 acceptance (docs/acceptance/timeway-v1.md, awasfie/salesos): invite member B, B accepts, B is a member.
 * Runs on every PR via .github/workflows/j9-acceptance.yml. Test users only (users fixture, @example.com),
 * local mailhog, CI database: no live keys, no production writes.
 *
 * PASS lines asserted:
 *   1. owner A invites B from /members: the invite shows under Pending invitations and an email with the accept link arrives
 *   2. B opens the emailed link signed in, presses Accept: lands on /event-types
 *   3. membership: B is a member of A's org with the invited role, the invite is consumed, B's working org is A's org
 *   4. /members shows B in the members table and the pending invite is gone (what A sees)
 */
import { JSDOM } from "jsdom";
import { expect } from "@playwright/test";

import { withTwPlatform } from "@calcom/prisma/tw-org-context";

import { test } from "./lib/fixtures";
import { getEmailsReceivedByUser } from "./lib/testUtils";

test.describe.configure({ mode: "serial" });

test.describe("J9 invite accept → membership", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("owner invites B, B accepts from the emailed link, B is a member", async ({
    page,
    users,
    prisma,
    emails,
    browser,
  }) => {
    const owner = await users.create({ name: "J9 Owner" });
    const invitee = await users.create({ name: "J9 Invitee" });

    // Fixture setup (platform scope, as the other tw fixtures): A owns the org, B starts outside it.
    const orgId = await withTwPlatform(prisma, "e2e fixture", async (tx) => {
      const mine = await tx.organizationMember.findFirst({
        where: { userId: owner.id },
        select: { orgId: true },
      });
      if (!mine) throw new Error("fixture: owner has no org");
      await tx.organizationMember.updateMany({
        where: { orgId: mine.orgId, userId: owner.id },
        data: { role: "owner" },
      });
      await tx.organizationMember.deleteMany({ where: { userId: invitee.id } });
      await tx.user.update({ where: { id: invitee.id }, data: { twOrgId: null } });
      return mine.orgId;
    });

    // 1. A invites B from the UI.
    await owner.apiLogin();
    await page.goto("/members");
    await page.getByTestId("dashboard-shell").getByTestId("invite-member").click();
    await page.locator('input[name="invite-email"]').fill(invitee.email);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByTestId("dashboard-shell").getByTestId("invites-table")).toContainText(invitee.email);

    const received = await getEmailsReceivedByUser({ emails, userEmail: invitee.email });
    expect(received?.total).toBe(1);
    const html = received?.items[0].html ?? "";
    const href = new JSDOM(html).window.document
      .querySelector('a[href*="/members/accept?token="]')
      ?.getAttribute("href");
    expect(href, "invite email carries the accept link").toBeTruthy();
    const link = new URL(href as string);

    // 2. B (own browser context) opens the link and accepts.
    const [bContext, bPage] = await invitee.apiLoginOnNewBrowser(browser);
    try {
      await bPage.goto(`${link.pathname}${link.search}`);
      await bPage.getByRole("button", { name: "Accept invitation" }).click();
      await bPage.waitForURL("**/event-types**");

      // 3. Membership row, consumed invite, working org.
      const state = await withTwPlatform(prisma, "e2e assert", async (tx) => ({
        member: await tx.organizationMember.findUnique({
          where: { orgId_userId: { orgId, userId: invitee.id } },
          select: { role: true },
        }),
        invite: await tx.organizationInvite.findFirst({
          where: { orgId, email: invitee.email },
          select: { acceptedAt: true },
        }),
        user: await tx.user.findUnique({ where: { id: invitee.id }, select: { twOrgId: true } }),
      }));
      expect(state.member?.role).toBe("member");
      expect(state.invite?.acceptedAt).not.toBeNull();
      expect(state.user?.twOrgId).toBe(orgId);

    } finally {
      await bContext.close();
    }

    // B signs in again (a session is scoped to users.twOrgId when minted) and sees the org's member list with themselves in it.
    const [b2Context, b2Page] = await invitee.apiLoginOnNewBrowser(browser);
    try {
      await b2Page.goto("/members");
      await expect(b2Page.getByTestId("dashboard-shell").getByTestId("members-table")).toContainText(invitee.email);
    } finally {
      await b2Context.close();
    }

    // 4. A sees B as a member and no pending invite left.
    await page.goto("/members");
    await expect(page.getByTestId("dashboard-shell").getByTestId("members-table")).toContainText(invitee.email);
    await expect(page.getByTestId("dashboard-shell").getByTestId("invites-table")).toHaveCount(0);
  });
});
