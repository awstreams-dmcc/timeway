import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";
import { describe, expect, it, vi } from "vitest";
import { createOrganization } from "./createOrganization";

const mk = (createImpl?: () => unknown, owned = 0) => ({
  organizationMember: { count: vi.fn(async () => owned) },
  organization: {
    create: vi.fn(createImpl ?? (async () => ({ id: "6f1c2b1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", slug: "acme" }))),
  },
  user: { updateMany: vi.fn() },
});
const run = (db: ReturnType<typeof mk>, input: Partial<Parameters<typeof createOrganization>[1]> = {}) =>
  runWithTwPlatform("test", () => createOrganization(db as never, { userId: 7, name: "Acme", slug: "acme", ...input }));

describe("createOrganization", () => {
  it("creates org + owner member in one nested create and adopts it for an org-less user", async () => {
    const db = mk();
    const r = await run(db, { logoUrl: "data:image/png;base64,AAA" });
    expect(r).toEqual({ ok: true, orgId: "6f1c2b1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", slug: "acme" });
    expect(db.organization.create).toHaveBeenCalledTimes(1);
    expect(db.organization.create.mock.calls[0][0].data).toMatchObject({
      slug: "acme",
      name: "Acme",
      logoUrl: "data:image/png;base64,AAA",
      members: { create: { userId: 7, role: "owner" } },
    });
    expect(db.user.updateMany).toHaveBeenCalledWith({ where: { id: 7, twOrgId: null }, data: { twOrgId: r.ok && r.orgId } });
  });
  it("duplicate slug (P2002) returns an inline slug error and writes nothing else", async () => {
    const db = mk(() => {
      throw Object.assign(new Error("unique"), { code: "P2002" });
    });
    expect(await run(db)).toEqual({ ok: false, field: "slug", code: "taken" });
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });
  it("rejects bad input before touching the db", async () => {
    const db = mk();
    expect(await run(db, { name: "  " })).toMatchObject({ field: "name" });
    expect(await run(db, { slug: "A b" })).toMatchObject({ field: "slug", code: "invalid" });
    expect(await run(db, { slug: "u-42" })).toMatchObject({ field: "slug", code: "invalid" });
    expect(await run(db, { logoUrl: "x".repeat(800_000) })).toMatchObject({ field: "logo" });
    expect(db.organization.create).not.toHaveBeenCalled();
  });
  it("rethrows other errors (a failed member insert leaves neither row)", async () => {
    const db = mk(() => {
      throw new Error("boom");
    });
    await expect(run(db)).rejects.toThrow("boom");
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });
  it("accepts only base64 raster data-URL logos", async () => {
    for (const bad of ["https://evil.example/x.png", "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "data:image/svg+xml;base64,PHN2Zz4="]) {
      const db = mk();
      expect(await run(db, { logoUrl: bad })).toEqual({ ok: false, field: "logo", code: "invalid" });
      expect(db.organization.create).not.toHaveBeenCalled();
    }
    for (const good of ["data:image/png;base64,AAA=", "data:image/jpeg;base64,AAA", "data:image/webp;base64,AAA", "data:image/gif;base64,AAA"]) {
      expect((await run(mk(), { logoUrl: good })).ok).toBe(true);
    }
  });
  it("refuses past the per-user org cap and writes nothing", async () => {
    const db = mk(undefined, 5);
    expect(await run(db)).toEqual({ ok: false, field: "form", code: "limit" });
    expect(db.organization.create).not.toHaveBeenCalled();
    expect((await run(mk(undefined, 4))).ok).toBe(true);
  });
  it("refuses to run outside a platform scope", async () => {
    await expect(createOrganization(mk() as never, { userId: 1, name: "a", slug: "ab" })).rejects.toThrow(/platform scope/);
  });
});
