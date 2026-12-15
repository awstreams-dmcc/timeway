import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  preview: vi.fn(),
  accept: vi.fn(),
  user: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  schedule: { updateMany: vi.fn() },
  eventType: { updateMany: vi.fn() },
}));

vi.mock("@calcom/features/tw-members/members", () => ({
  previewInvite: h.preview,
  acceptInvite: h.accept,
}));
vi.mock("@calcom/lib/logger", () => ({ default: { getSubLogger: () => ({ warn: vi.fn() }) } }));
vi.mock("@calcom/prisma", () => ({ prisma: {} }));
vi.mock("@calcom/prisma/tw-org-context", () => ({
  withTwPlatform: async (_c: unknown, _r: string, fn: (tx: unknown) => unknown) =>
    fn({ user: h.user, schedule: h.schedule, eventType: h.eventType }),
}));

import { inviteLandingPath, joinInvitedOrg } from "./tw-invite";

beforeEach(() => vi.clearAllMocks());

describe("invite-accept link", () => {
  it("new invitee goes to sign-up carrying the invite token, not the sign-in page", async () => {
    h.preview.mockResolvedValue({ email: "md@awstreams.com", orgName: "awstreams-qa", role: "member" });
    h.user.findFirst.mockResolvedValue(null);
    expect(await inviteLandingPath("tok")).toBe("/signup?inviteToken=tok");
  });
  it("invitee who already has an account goes to sign-in with the email and a return to accept", async () => {
    h.preview.mockResolvedValue({ email: "md@awstreams.com", orgName: "awstreams-qa", role: "member" });
    h.user.findFirst.mockResolvedValue({ id: 5 });
    const p = await inviteLandingPath("tok");
    expect(p).toContain("/auth/login?email=md%40awstreams.com");
    expect(decodeURIComponent(p)).toContain("/members/accept?token=tok");
  });
  it("dead token falls back to sign-in", async () => {
    h.preview.mockResolvedValue(null);
    expect(await inviteLandingPath("x")).toMatch(/^\/auth\/login\?callbackUrl=/);
  });
});

describe("after verification", () => {
  it("creates the membership and moves the user into the inviting org", async () => {
    h.accept.mockResolvedValue({ orgId: "org-qa", role: "member" });
    h.user.findUnique.mockResolvedValue({ twOrgId: "personal" });
    const r = await joinInvitedOrg({ token: "tok", userId: 42, email: "md@awstreams.com" });
    expect(h.accept).toHaveBeenCalledWith(expect.anything(), {
      token: "tok",
      userId: 42,
      userEmail: "md@awstreams.com",
    });
    expect(r).toEqual({ orgId: "org-qa", role: "member" });
    expect(h.user.update).toHaveBeenCalledWith({
      where: { id: 42 },
      data: { twOrgId: "org-qa", completedOnboarding: true },
    });
    expect(h.schedule.updateMany).toHaveBeenCalledWith({
      where: { userId: 42, twOrgId: "personal" },
      data: { twOrgId: "org-qa" },
    });
  });
  it("a bad token does not break verification and changes nothing", async () => {
    h.accept.mockRejectedValue(Object.assign(new Error("x"), { code: "not_found" }));
    expect(await joinInvitedOrg({ token: "bad", userId: 42, email: "a@b.co" })).toBeNull();
    expect(h.user.update).not.toHaveBeenCalled();
    expect(await joinInvitedOrg({ token: undefined, userId: 42, email: "a@b.co" })).toBeNull();
  });
});
