import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/prisma", () => ({ prisma: {} }));
vi.mock("@calcom/prisma/tw-org-context", () => ({
  withTwPlatform: async (c: any, _r: string, fn: any) => fn(c),
}));

import { addMembers, createTeam, listAddableMembers, TeamsError } from "./teams";

const ORG = "11111111-1111-4111-8111-111111111111";

function db(over: Record<string, unknown> = {}) {
  return {
    organizationMember: {
      findMany: vi.fn(async (a: any) =>
        a.where.userId?.in
          ? a.where.userId.in.filter((i: number) => i !== 99).map((userId: number) => ({ userId }))
          : a.where.orgId
          ? [
              { user: { id: 1, name: "A", email: "a@x", username: "a" } },
              { user: { id: 2, name: "B", email: "b@x", username: "b" } },
            ]
          : [{ orgId: ORG }]
      ),
    },
    user: { findUnique: vi.fn(async () => ({ twOrgId: ORG })) },
    membership: {
      findUnique: vi.fn(async () => ({ role: "OWNER", accepted: true })),
      findMany: vi.fn(async () => [{ userId: 1 }]),
      createMany: vi.fn(async (a: any) => ({ count: a.data.length })),
    },
    team: {
      findFirst: vi.fn(async (a: any) => (a.where.slug === "sales" ? { id: 1 } : null)),
      create: vi.fn(async (a: any) => ({ id: 5, name: a.data.name, slug: a.data.slug })),
    },
    ...over,
  } as any;
}

describe("tw-teams", () => {
  it("creates a team with the caller as OWNER and a unique slug", async () => {
    const p = db();
    const t = await createTeam(p, 1, { name: "Sales" });
    expect(t.slug).toBe("sales-2");
    expect(p.team.create.mock.calls[0][0].data.members.create).toMatchObject({ userId: 1, role: "OWNER" });
  });
  it("refuses a user with no org", async () => {
    const p = db({ organizationMember: { findMany: vi.fn(async () => []) } });
    await expect(createTeam(p, 1, { name: "X" })).rejects.toBeInstanceOf(TeamsError);
  });
  it("picker lists only org members not already on the team", async () => {
    const r = await listAddableMembers(db(), 1, 5);
    expect(r.map((x) => x.userId)).toEqual([2]);
  });
  it("adds org members and rejects outsiders", async () => {
    const p = db();
    expect(await addMembers(p, 1, 5, [2, 3])).toEqual({ added: 2 });
    await expect(addMembers(p, 1, 5, [2, 99])).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(p.membership.createMany).toHaveBeenCalledTimes(1);
  });
  it("non-admin members cannot add", async () => {
    const p = db();
    p.membership.findUnique = vi.fn(async () => ({ role: "MEMBER", accepted: true }));
    await expect(addMembers(p, 1, 5, [2])).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
