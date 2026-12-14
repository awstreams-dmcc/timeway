import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";
import { describe, expect, it, vi } from "vitest";
import { provisionPersonalOrg } from "./personalOrg";

const mk = (existingOrg: string | null) => {
  const db = {
    user: { findUnique: vi.fn().mockResolvedValue({ twOrgId: existingOrg }), update: vi.fn() },
    organization: { create: vi.fn().mockResolvedValue({ id: "6f1c2b1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b" }) },
    schedule: { updateMany: vi.fn() },
    eventType: { updateMany: vi.fn() },
  };
  return db;
};

describe("provisionPersonalOrg", () => {
  it("creates an org with the user as owner, stamps the user and the rows created with it", async () => {
    const db = mk(null);
    const id = await runWithTwPlatform("signup", () => provisionPersonalOrg(db as never, { id: 42, username: "ana" }));
    expect(id).toBe("6f1c2b1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b");
    expect(db.organization.create.mock.calls[0][0].data).toMatchObject({
      slug: "u-42",
      members: { create: { userId: 42, role: "owner" } },
    });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 42 }, data: { twOrgId: id } });
    expect(db.schedule.updateMany).toHaveBeenCalled();
    expect(db.eventType.updateMany).toHaveBeenCalled();
  });
  it("is idempotent: a user that already has an org gets no second one", async () => {
    const db = mk("11111111-1111-4111-8111-111111111111");
    const id = await runWithTwPlatform("signup", () => provisionPersonalOrg(db as never, { id: 42 }));
    expect(id).toBe("11111111-1111-4111-8111-111111111111");
    expect(db.organization.create).not.toHaveBeenCalled();
  });
  it("refuses to run outside a platform scope", async () => {
    await expect(provisionPersonalOrg(mk(null) as never, { id: 42 })).rejects.toThrow(/platform scope/);
  });
});
