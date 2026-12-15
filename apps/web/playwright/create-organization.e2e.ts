import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

test.describe.configure({ mode: "parallel" });

// TW-ORG-CREATE (t_3da53943): create an organisation from the customer screen.
test.describe("Create organisation", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("creates org + owner membership, shows the slug-taken error inline, lands on the profile", async ({
    page,
    users,
    prisma,
  }) => {
    const user = await users.create();
    await user.apiLogin();
    const slug = `e2e-org-${Date.now().toString(36)}`;

    // Entry from the settings profile page (menu entry) and the create screen itself.
    await page.goto("/settings/organizations/profile");
    await page.waitForURL(/\/(onboarding\/organization\/about|settings\/organizations\/profile)/);
    await page.goto("/onboarding/organization/about");
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await expect(page.locator('input[name="slug"]')).toBeVisible();
    // The uploader renders its file input (name=id) only inside the dialog it opens.
    await page.getByTestId("open-upload-avatar-dialog").click();
    await expect(page.locator('input[name="org-logo-upload"]')).toBeAttached();
    await page.keyboard.press("Escape");

    await page.fill('input[name="name"]', "E2E Org");
    await page.fill('input[name="slug"]', slug);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/settings/organizations/profile");
    await expect(page.locator('[data-testid="org-profile-slug"]')).toHaveText(slug);

    const orgs = await prisma.organization.findMany({
      where: { slug },
      select: { id: true, members: { select: { userId: true, role: true } } },
    });
    expect(orgs).toHaveLength(1);
    expect(orgs[0].members).toEqual([{ userId: user.id, role: "owner" }]);

    // Duplicate slug: inline error, nothing written.
    await page.goto("/onboarding/organization/about");
    await page.fill('input[name="name"]', "E2E Org again");
    await page.fill('input[name="slug"]', slug);
    await page.click('button[type="submit"]');
    await expect(page.locator('[data-testid="org-slug-error"]')).toBeVisible();
    expect(await prisma.organization.count({ where: { slug } })).toBe(1);

    await prisma.organizationMember.deleteMany({ where: { orgId: orgs[0].id } });
    await prisma.organization.deleteMany({ where: { id: orgs[0].id } });
  });
});
