/**
 * TW-MEMBERS: invite / resend / change-role / remove / accept for tw_organization_member.
 *
 * Every function takes the caller's org id and user id from the SESSION (CC-13), never from a
 * request parameter. Mutations require owner or admin; only an owner may grant or touch the owner role.
 * The last owner can be neither demoted nor removed.
 */
import { createHash, randomBytes } from "node:crypto";

export type OrgRole = "owner" | "admin" | "member";
export const INVITE_TTL_DAYS = 7;

export class MembersError extends Error {
  constructor(
    public code: "forbidden" | "not_found" | "invalid" | "conflict" | "expired",
    message: string
  ) {
    super(message);
    this.name = "MembersError";
  }
}

export const canManageMembers = (role: OrgRole | null | undefined) => role === "owner" || role === "admin";

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function newInviteToken() {
  return randomBytes(32).toString("hex");
}
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

/**
 * The name an invitee should see for an org. A personal org (slug `u-<ownerId>`) is created at sign-up with the
 * owner's username as its name when no display name existed yet, so a stored name equal to the owner's
 * username or email is a placeholder: prefer the owner's display name. Any other org name is shown as stored.
 * Never returns the slug.
 */
export function orgDisplayName(
  org: { slug: string; name: string | null },
  owner?: { name?: string | null; username?: string | null; email?: string | null } | null
): string {
  const stored = (org.name ?? "").trim();
  const ownerName = (owner?.name ?? "").trim();
  const placeholder = [owner?.username, owner?.email]
    .filter((v): v is string => !!v)
    .map((v) => v.trim().toLowerCase());
  if (ownerName && (!stored || placeholder.includes(stored.toLowerCase()))) return ownerName;
  if (stored && stored !== org.slug) return stored;
  return ownerName || "";
}

/** Whether `actor` may set/alter `target` role (target = role being granted or currently held). */
export function assertCanAssign(actor: OrgRole, target: OrgRole) {
  if (!canManageMembers(actor))
    throw new MembersError("forbidden", "Only owners and admins can manage members");
  if (target === "owner" && actor !== "owner")
    throw new MembersError("forbidden", "Only an owner can grant or change the owner role");
}

type Row = Record<string, unknown>;
/** Minimal Prisma-shaped surface (a tx inside withTwOrg / withTwPlatform). */
export interface MembersDb {
  organizationMember: {
    findUnique(args: Row): Promise<{ id: string; userId: number; role: OrgRole; orgId: string } | null>;
    count(args: Row): Promise<number>;
    update(args: Row): Promise<unknown>;
    delete(args: Row): Promise<unknown>;
    create(args: Row): Promise<{ id: string } | unknown>;
  };
  organizationInvite: {
    findUnique(args: Row): Promise<{
      id: string;
      orgId: string;
      email: string;
      role: OrgRole;
      expiresAt: Date;
      acceptedAt: Date | null;
      org?: { name: string } | null;
    } | null>;
    upsert(args: Row): Promise<{ id: string }>;
    update(args: Row): Promise<unknown>;
    delete(args: Row): Promise<unknown>;
  };
}

export async function callerRole(db: MembersDb, orgId: string, userId: number): Promise<OrgRole | null> {
  const row = await db.organizationMember.findUnique({ where: { orgId_userId: { orgId, userId } } });
  return row?.role ?? null;
}

export async function requireManager(db: MembersDb, orgId: string, userId: number) {
  const role = await callerRole(db, orgId, userId);
  if (!canManageMembers(role))
    throw new MembersError("forbidden", "Only owners and admins can manage members");
  return role as OrgRole;
}

/** Create or refresh the invite row; returns the plaintext token to mail (never stored). */
export async function createInvite(
  db: MembersDb,
  a: { orgId: string; actorId: number; email: string; role: OrgRole; now?: Date }
) {
  const actorRole = await requireManager(db, a.orgId, a.actorId);
  assertCanAssign(actorRole, a.role);
  const email = normalizeEmail(a.email);
  if (!isValidEmail(email)) throw new MembersError("invalid", "Enter a valid email address");
  const now = a.now ?? new Date();
  const token = newInviteToken();
  const data = {
    role: a.role,
    tokenHash: hashInviteToken(token),
    invitedById: a.actorId,
    expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * 86400_000),
    lastSentAt: now,
    acceptedAt: null,
  };
  const invite = await db.organizationInvite.upsert({
    where: { orgId_email: { orgId: a.orgId, email } },
    create: { orgId: a.orgId, email, ...data },
    update: data,
  });
  return { inviteId: invite.id, email, token, role: a.role, expiresAt: data.expiresAt };
}

/** Resend = new token + new expiry (the old link stops working); returns the token to mail. */
export async function resendInvite(
  db: MembersDb,
  a: { orgId: string; actorId: number; inviteId: string; now?: Date }
) {
  const actorRole = await requireManager(db, a.orgId, a.actorId);
  const inv = await db.organizationInvite.findUnique({ where: { id: a.inviteId } });
  if (!inv || inv.orgId !== a.orgId || inv.acceptedAt)
    throw new MembersError("not_found", "Invite not found");
  assertCanAssign(actorRole, inv.role);
  const now = a.now ?? new Date();
  const token = newInviteToken();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 86400_000);
  await db.organizationInvite.update({
    where: { id: inv.id },
    data: { tokenHash: hashInviteToken(token), expiresAt, lastSentAt: now },
  });
  return { email: inv.email, token, role: inv.role, expiresAt };
}

export async function revokeInvite(db: MembersDb, a: { orgId: string; actorId: number; inviteId: string }) {
  await requireManager(db, a.orgId, a.actorId);
  const inv = await db.organizationInvite.findUnique({ where: { id: a.inviteId } });
  if (!inv || inv.orgId !== a.orgId) throw new MembersError("not_found", "Invite not found");
  await db.organizationInvite.delete({ where: { id: inv.id } });
}

async function otherOwnerExists(db: MembersDb, orgId: string, exceptId: string) {
  return (await db.organizationMember.count({ where: { orgId, role: "owner", id: { not: exceptId } } })) > 0;
}

export async function changeRole(
  db: MembersDb,
  a: { orgId: string; actorId: number; memberId: string; role: OrgRole }
) {
  const actorRole = await requireManager(db, a.orgId, a.actorId);
  const m = await db.organizationMember.findUnique({ where: { id: a.memberId } });
  if (!m || m.orgId !== a.orgId) throw new MembersError("not_found", "Member not found");
  assertCanAssign(actorRole, a.role);
  assertCanAssign(actorRole, m.role);
  if (m.role === "owner" && a.role !== "owner" && !(await otherOwnerExists(db, a.orgId, m.id)))
    throw new MembersError("conflict", "An organization needs at least one owner");
  await db.organizationMember.update({ where: { id: m.id }, data: { role: a.role } });
}

export async function removeMember(db: MembersDb, a: { orgId: string; actorId: number; memberId: string }) {
  const actorRole = await requireManager(db, a.orgId, a.actorId);
  const m = await db.organizationMember.findUnique({ where: { id: a.memberId } });
  if (!m || m.orgId !== a.orgId) throw new MembersError("not_found", "Member not found");
  assertCanAssign(actorRole, m.role);
  if (m.role === "owner" && !(await otherOwnerExists(db, a.orgId, m.id)))
    throw new MembersError("conflict", "An organization needs at least one owner");
  await db.organizationMember.delete({ where: { id: m.id } });
  return { membershipId: m.id };
}

/**
 * Accept: run in platform scope (the invitee has no membership yet). The signed-in user's email must
 * equal the invited email. Creates the membership and marks the invite accepted.
 */
export async function acceptInvite(
  db: MembersDb,
  a: { token: string; userId: number; userEmail: string; now?: Date }
) {
  const inv = await db.organizationInvite.findUnique({ where: { tokenHash: hashInviteToken(a.token) } });
  if (!inv || inv.acceptedAt) throw new MembersError("not_found", "This invite is no longer valid");
  if (inv.expiresAt.getTime() < (a.now ?? new Date()).getTime())
    throw new MembersError("expired", "This invite has expired; ask for a new one");
  if (normalizeEmail(a.userEmail) !== normalizeEmail(inv.email))
    throw new MembersError("forbidden", "This invite was sent to a different email address");
  const existing = await db.organizationMember.findUnique({
    where: { orgId_userId: { orgId: inv.orgId, userId: a.userId } },
  });
  const created = existing
    ? null
    : ((await db.organizationMember.create({
        data: { orgId: inv.orgId, userId: a.userId, role: inv.role },
      })) as { id?: string } | null);
  await db.organizationInvite.update({
    where: { id: inv.id },
    data: { acceptedAt: a.now ?? new Date() },
  });
  return {
    orgId: inv.orgId,
    role: existing?.role ?? inv.role,
    /** Set only when this call created the membership (Passport seat sync keys on it). */
    createdMembershipId: created?.id ?? null,
  };
}

export type InvitePreview = { email: string; orgName: string; role: OrgRole };

/**
 * Read-only look at an invite link (platform scope, token is the credential): the invited email and org name
 * for the sign-up screen. Returns null when the token is unknown, used or expired.
 */
export async function previewInvite(
  db: MembersDb,
  a: { token: string; now?: Date }
): Promise<InvitePreview | null> {
  const inv = await db.organizationInvite.findUnique({
    where: { tokenHash: hashInviteToken(a.token) },
    include: { org: { select: { name: true } } },
  });
  if (!inv || inv.acceptedAt) return null;
  if (inv.expiresAt.getTime() < (a.now ?? new Date()).getTime()) return null;
  return { email: normalizeEmail(inv.email), orgName: inv.org?.name ?? "", role: inv.role };
}
