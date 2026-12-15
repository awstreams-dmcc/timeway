/**
 * TW-ORG-CREATE (card t_3da53943): a signed-in user creates an organisation from a customer screen.
 * One nested create = one transaction: tw_organization + owner tw_organization_member, or neither.
 * Must run in a platform scope (the user may have no org yet). Reuses the personalOrg pattern; no schema change.
 */
import type { PrismaClient } from "@calcom/prisma";
import { getTwOrgContext } from "@calcom/prisma/tw-org-context";

export const ORG_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
// u-<id> is the personal-org namespace (provisionPersonalOrg); keep customer slugs out of it.
const RESERVED = /^u-\d+$/;
export const MAX_LOGO_LENGTH = 700_000;
// Logos are stored inline as base64 images only: no http(s), javascript:, or data:text/html (svg excluded: scriptable).
export const LOGO_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_ORGS_PER_USER = 5;

export type CreateOrganizationInput = { userId: number; name: string; slug: string; logoUrl?: string | null };
export type CreateOrganizationResult =
  | { ok: true; orgId: string; slug: string }
  | { ok: false; field: "name" | "slug" | "logo" | "form"; code: "required" | "invalid" | "taken" | "too_large" | "limit" };

export async function createOrganization(
  prisma: PrismaClient,
  input: CreateOrganizationInput
): Promise<CreateOrganizationResult> {
  if (getTwOrgContext()?.kind !== "platform") {
    throw new Error("createOrganization must run in a platform scope");
  }
  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  const logoUrl = input.logoUrl?.trim() || null;
  if (!name) return { ok: false, field: "name", code: "required" };
  if (name.length > 100) return { ok: false, field: "name", code: "invalid" };
  if (!ORG_SLUG_RE.test(slug) || RESERVED.test(slug)) return { ok: false, field: "slug", code: "invalid" };
  if (logoUrl && logoUrl.length > MAX_LOGO_LENGTH) return { ok: false, field: "logo", code: "too_large" };
  if (logoUrl && !LOGO_RE.test(logoUrl)) return { ok: false, field: "logo", code: "invalid" };
  const owned = await prisma.organizationMember.count({ where: { userId: input.userId, role: "owner" } });
  if (owned >= MAX_ORGS_PER_USER) return { ok: false, field: "form", code: "limit" };

  try {
    const org = await prisma.organization.create({
      data: { slug, name, logoUrl, members: { create: { userId: input.userId, role: "owner" } } },
      select: { id: true, slug: true },
    });
    // A user with no org is org-less (public pages 404, RLS sees nothing): the new org becomes theirs.
    await prisma.user.updateMany({ where: { id: input.userId, twOrgId: null }, data: { twOrgId: org.id } });
    return { ok: true, orgId: org.id, slug: org.slug };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return { ok: false, field: "slug", code: "taken" };
    throw e;
  }
}
