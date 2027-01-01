// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// TW-T14b: the replay guard is wired through the production authorizePassport, backed by the DB
// (VerificationToken unique constraint), not just the injectable dep in passportAuth.
const h = vi.hoisted(() => {
  const tokens = new Map<string, { identifier: string; expires: Date }>();
  const db = {
    verificationToken: {
      create: vi.fn(async ({ data }: { data: { identifier: string; token: string; expires: Date } }) => {
        if (tokens.has(data.token)) throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
        tokens.set(data.token, data);
        return data;
      }),
      deleteMany: vi.fn(async ({ where }: { where: { identifier: string; expires: { lt: Date } } }) => {
        for (const [k, v] of tokens) if (v.identifier === where.identifier && v.expires < where.expires.lt) tokens.delete(k);
      }),
    },
    user: { findFirst: vi.fn(async () => ({ id: 7, email: "owner@example.com", username: "owner", locked: false })), update: vi.fn(), findUnique: vi.fn(async () => null) },
    account: { findUnique: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) =>
      fn({ $executeRaw: async () => 1, $queryRaw: async () => [{ id: "tw-org", status: "active", identityMode: "passport" }] })
    ),
  };
  return { tokens, db };
});

vi.mock("@calcom/prisma", () => ({ prisma: h.db, default: h.db }));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: vi.fn().mockImplementation(function () {
    return { findByEmailAndIncludeProfilesAndPassword: vi.fn(async () => null) };
  }),
}));
vi.mock("./passportGrant", () => ({
  verifyPassportGrant: vi.fn(async (t: string) => ({
    accountId: "acc-1",
    email: "owner@example.com",
    organizationIds: ["org-p"],
    jti: t === "nojti" ? undefined : t,
    exp: Math.floor(Date.now() / 1000) + 120,
  })),
}));

describe("authorizePassport replay guard (production wiring)", () => {
  it("second use of the same grant is refused; a fresh grant is accepted; claim outlives the grant", async () => {
    for (const k of Object.keys(process.env)) if (/^STRIPE/i.test(k)) delete process.env[k];
    process.env.TW_IDENTITY_MODE = "passport";
    process.env.PASSPORT_BASE_URL = "https://passport.example";
    const { authorizePassport } = await import("@calcom/features/auth/lib/next-auth-options");
    await expect(authorizePassport({ grant: "jti-1" })).resolves.toBeNull(); // user repo mock returns null after auth passed
    expect(h.tokens.size).toBe(1);
    const claim = [...h.tokens.values()][0];
    expect(claim.expires.getTime()).toBeGreaterThan(Date.now() + 120_000);
    await expect(authorizePassport({ grant: "jti-1" })).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(authorizePassport({ grant: "jti-2" })).resolves.toBeNull();
    expect(h.tokens.size).toBe(2);
    await expect(authorizePassport({ grant: "nojti" })).rejects.toMatchObject({ code: "invalid_grant" });
    delete process.env.TW_IDENTITY_MODE;
    delete process.env.PASSPORT_BASE_URL;
  });
});
