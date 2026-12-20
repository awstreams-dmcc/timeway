import { describe, expect, it } from "vitest";
import {
  acceptInvite,
  changeRole,
  createInvite,
  hashInviteToken,
  orgDisplayName,
  previewInvite,
  type MembersDb,
  type MembersError,
  type OrgRole,
  removeMember,
  resendInvite,
} from "./members";

type M = { id: string; orgId: string; userId: number; role: OrgRole };
type I = {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  tokenHash: string;
  expiresAt: Date;
  acceptedAt: Date | null;
};

function makeDb(members: M[], invites: I[] = []) {
  const db = {
    organizationMember: {
      findUnique: async ({ where }: any) =>
        members.find((m) =>
          where.id
            ? m.id === where.id
            : m.orgId === where.orgId_userId.orgId && m.userId === where.orgId_userId.userId
        ) ?? null,
      count: async ({ where }: any) =>
        members.filter((m) => m.orgId === where.orgId && m.role === where.role && m.id !== where.id.not)
          .length,
      update: async ({ where, data }: any) => Object.assign(members.find((m) => m.id === where.id)!, data),
      delete: async ({ where }: any) =>
        members.splice(
          members.findIndex((m) => m.id === where.id),
          1
        ),
      create: async ({ data }: any) => {
        const row = { id: `m${members.length + 1}`, ...data };
        members.push(row);
        return row;
      },
    },
    organizationInvite: {
      findUnique: async ({ where }: any) =>
        invites.find((i) => (where.id ? i.id === where.id : i.tokenHash === where.tokenHash)) ?? null,
      upsert: async ({ where, create, update }: any) => {
        const k = where.orgId_email;
        const ex = invites.find((i) => i.orgId === k.orgId && i.email === k.email);
        if (ex) return Object.assign(ex, update);
        const row = { id: `i${invites.length + 1}`, ...create };
        invites.push(row);
        return row;
      },
      update: async ({ where, data }: any) => Object.assign(invites.find((i) => i.id === where.id)!, data),
      delete: async ({ where }: any) =>
        invites.splice(
          invites.findIndex((i) => i.id === where.id),
          1
        ),
    },
  };
  return db as unknown as MembersDb;
}
const O = "org-1";
const base = (): M[] => [
  { id: "m1", orgId: O, userId: 1, role: "owner" },
  { id: "m2", orgId: O, userId: 2, role: "admin" },
  { id: "m3", orgId: O, userId: 3, role: "member" },
];
const code = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e) => (e as MembersError).code
  );

describe("tw-members", () => {
  it("non owner/admin cannot invite, resend, change role or remove", async () => {
    const db = makeDb(base());
    expect(await code(createInvite(db, { orgId: O, actorId: 3, email: "a@b.co", role: "member" }))).toBe(
      "forbidden"
    );
    expect(await code(changeRole(db, { orgId: O, actorId: 3, memberId: "m2", role: "member" }))).toBe(
      "forbidden"
    );
    expect(await code(removeMember(db, { orgId: O, actorId: 3, memberId: "m2" }))).toBe("forbidden");
    expect(await code(resendInvite(db, { orgId: O, actorId: 3, inviteId: "i1" }))).toBe("forbidden");
    expect(await code(createInvite(db, { orgId: O, actorId: 99, email: "a@b.co", role: "member" }))).toBe(
      "forbidden"
    );
  });
  it("admin invites; token stored hashed; reinvite refreshes the row", async () => {
    const invites: I[] = [];
    const db = makeDb(base(), invites);
    const r = await createInvite(db, { orgId: O, actorId: 2, email: " New@B.co ", role: "member" });
    expect(r.email).toBe("new@b.co");
    expect(invites[0].tokenHash).toBe(hashInviteToken(r.token));
    expect(invites[0].tokenHash).not.toBe(r.token);
    await createInvite(db, { orgId: O, actorId: 2, email: "new@b.co", role: "admin" });
    expect(invites).toHaveLength(1);
    expect(invites[0].role).toBe("admin");
  });
  it("admin cannot grant or touch owner; rejects bad email", async () => {
    const db = makeDb(base());
    expect(await code(createInvite(db, { orgId: O, actorId: 2, email: "a@b.co", role: "owner" }))).toBe(
      "forbidden"
    );
    expect(await code(changeRole(db, { orgId: O, actorId: 2, memberId: "m1", role: "member" }))).toBe(
      "forbidden"
    );
    expect(await code(removeMember(db, { orgId: O, actorId: 2, memberId: "m1" }))).toBe("forbidden");
    expect(await code(createInvite(db, { orgId: O, actorId: 2, email: "nope", role: "member" }))).toBe(
      "invalid"
    );
  });
  it("change role and remove work; last owner is protected; other org is not found", async () => {
    const members = base();
    const db = makeDb(members);
    await changeRole(db, { orgId: O, actorId: 2, memberId: "m3", role: "admin" });
    expect(members.find((m) => m.id === "m3")!.role).toBe("admin");
    expect(await code(changeRole(db, { orgId: O, actorId: 1, memberId: "m1", role: "admin" }))).toBe(
      "conflict"
    );
    expect(await code(removeMember(db, { orgId: O, actorId: 1, memberId: "m1" }))).toBe("conflict");
    await removeMember(db, { orgId: O, actorId: 2, memberId: "m3" });
    expect(members.map((m) => m.id)).toEqual(["m1", "m2"]);
    members.push({ id: "x", orgId: "other", userId: 9, role: "member" });
    expect(await code(removeMember(db, { orgId: O, actorId: 1, memberId: "x" }))).toBe("not_found");
  });
  it("resend rotates the token; old token stops working", async () => {
    const invites: I[] = [];
    const db = makeDb(base(), invites);
    const first = await createInvite(db, { orgId: O, actorId: 1, email: "n@b.co", role: "member" });
    const again = await resendInvite(db, { orgId: O, actorId: 1, inviteId: invites[0].id });
    expect(again.token).not.toBe(first.token);
    expect(await code(acceptInvite(db, { token: first.token, userId: 7, userEmail: "n@b.co" }))).toBe(
      "not_found"
    );
  });
  it("accept creates the membership; wrong email, expired and reuse are refused", async () => {
    const members = base();
    const invites: I[] = [];
    const db = makeDb(members, invites);
    const r = await createInvite(db, { orgId: O, actorId: 1, email: "n@b.co", role: "admin" });
    expect(await code(acceptInvite(db, { token: r.token, userId: 7, userEmail: "evil@b.co" }))).toBe(
      "forbidden"
    );
    const late = new Date(Date.now() + 8 * 86400_000);
    expect(await code(acceptInvite(db, { token: r.token, userId: 7, userEmail: "n@b.co", now: late }))).toBe(
      "expired"
    );
    await acceptInvite(db, { token: r.token, userId: 7, userEmail: "N@B.co" });
    expect(members.find((m) => m.userId === 7)).toMatchObject({ orgId: O, role: "admin" });
    expect(await code(acceptInvite(db, { token: r.token, userId: 7, userEmail: "n@b.co" }))).toBe(
      "not_found"
    );
  });
  it("invite -> preview (email + org) -> sign-up -> verify -> member row with the invited role", async () => {
    const members = base();
    const invites: I[] = [];
    const db = makeDb(members, invites);
    const r = await createInvite(db, { orgId: O, actorId: 1, email: "md@awstreams.com", role: "member" });
    // the sign-up screen reads the invite by token: invited email and org name, no account needed
    const withOrg = {
      ...db,
      organizationInvite: {
        ...db.organizationInvite,
        findUnique: async (a: any) => {
          const row = await db.organizationInvite.findUnique(a);
          return row ? { ...row, org: { name: "awstreams-qa" } } : null;
        },
      },
    } as unknown as MembersDb;
    expect(await previewInvite(withOrg, { token: r.token })).toEqual({
      email: "md@awstreams.com",
      orgName: "awstreams-qa",
      role: "member",
    });
    // unknown, expired and used tokens preview as null (the page falls back to sign-in)
    expect(await previewInvite(withOrg, { token: "nope" })).toBeNull();
    expect(
      await previewInvite(withOrg, { token: r.token, now: new Date(Date.now() + 8 * 86400_000) })
    ).toBeNull();
    // after verification the carried token creates the membership
    expect(members.find((m) => m.userId === 42)).toBeUndefined();
    await acceptInvite(db, { token: r.token, userId: 42, userEmail: "md@awstreams.com" });
    expect(members.find((m) => m.userId === 42)).toMatchObject({ orgId: O, role: "member" });
    expect(await previewInvite(withOrg, { token: r.token })).toBeNull();
  });
});

describe("orgDisplayName (invite email headline)", () => {
  const owner = { name: "AWstreams QA", username: "awstreams-qa", email: "qa@example.com" };
  it("uses the owner's display name when the stored name is the username placeholder", () => {
    expect(orgDisplayName({ slug: "u-31", name: "awstreams-qa" }, owner)).toBe("AWstreams QA");
  });
  it("keeps a real org name that differs from its slug", () => {
    expect(orgDisplayName({ slug: "acme-dental", name: "Acme Dental Clinic" }, owner)).toBe("Acme Dental Clinic");
    expect(orgDisplayName({ slug: "u-31", name: "Acme Dental Clinic" }, owner)).toBe("Acme Dental Clinic");
  });
  it("never returns the slug", () => {
    expect(orgDisplayName({ slug: "u-34", name: "u-34" }, { name: "Test Ten" })).toBe("Test Ten");
    expect(orgDisplayName({ slug: "u-34", name: "u-34" }, null)).toBe("");
  });
});
