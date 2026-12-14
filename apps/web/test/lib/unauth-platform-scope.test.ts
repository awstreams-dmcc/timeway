/**
 * Unauthenticated entry points have no session org; users/ResetPasswordRequest/VerificationToken are under RLS,
 * so each must run its DB work in a reviewed platform scope (J1b-2..4, 2026-12-10). One test per route.
 */
import { getTwOrgContext } from "@calcom/prisma/tw-org-context";
import { beforeEach, describe, expect, it, vi } from "vitest";

const seen: Record<string, unknown> = {};

vi.mock("@calcom/prisma", () => {
  const rec = (name: string, value: unknown) => async () => {
    seen[name] = getTwOrgContext();
    return value;
  };
  const prisma = {
    verificationToken: { findFirst: rec("verify-email", null) },
    user: { findUnique: rec("forgot-password", null), update: rec("x", {}) },
    resetPasswordRequest: { findFirst: rec("forgot-password-ssr", null), findFirstOrThrow: rec("reset-password", null) },
  };
  return { prisma, default: prisma };
});
vi.mock("@calcom/features/auth/lib/passwordResetRequest", () => ({ passwordResetRequest: vi.fn() }));
vi.mock("@calcom/lib/checkRateLimitAndThrowError", () => ({ checkRateLimitAndThrowError: vi.fn() }));
vi.mock("@calcom/features/onboarding/lib/onboarding-path.service", () => ({
  OnboardingPathService: { getGettingStartedPath: vi.fn() },
}));

describe("unauthenticated routes run in platform scope", () => {
  beforeEach(() => {
    for (const k of Object.keys(seen)) delete seen[k];
  });

  it("verify-email", async () => {
    const { handler } = await import("@lib/pages/auth/verify-email");
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await handler({ query: { token: "t" } } as never, res as never);
    expect(seen["verify-email"]).toEqual({ kind: "platform", reason: "verify-email" });
  });

  it("forgot-password POST", async () => {
    const { POST } = await import("app/api/auth/forgot-password/route");
    const req = new Request("http://x/api/auth/forgot-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co" }),
    });
    await POST(req as never, { params: Promise.resolve({}) });
    expect(seen["forgot-password"]).toEqual({ kind: "platform", reason: "forgot-password" });
  });

  it("forgot-password/[id] page", async () => {
    const { getServerSideProps } = await import("@server/lib/auth/forgot-password/[id]/getServerSideProps");
    await getServerSideProps({ params: { id: "r1" } } as never);
    expect(seen["forgot-password-ssr"]).toEqual({ kind: "platform", reason: "forgot-password-ssr" });
  });
});
