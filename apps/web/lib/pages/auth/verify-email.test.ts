import { beforeEach, describe, expect, it, vi } from "vitest";

const { findToken, findUser, updateUser, deleteToken, joinInvitedOrg, signIn, welcome } = vi.hoisted(() => ({
  findToken: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
  deleteToken: vi.fn(),
  joinInvitedOrg: vi.fn(),
  signIn: vi.fn(),
  welcome: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({
  prisma: {
    verificationToken: { findFirst: findToken, delete: deleteToken },
    user: { findFirst: findUser, update: updateUser, findUnique: vi.fn() },
    secondaryEmail: { update: vi.fn(), findUnique: vi.fn() },
  },
}));
vi.mock("@calcom/prisma/tw-org-context", () => ({ runWithTwPlatform: (_n: string, fn: () => unknown) => fn() }));
vi.mock("@calcom/prisma/enums", () => ({ CreationSource: {}, MembershipRole: {} }));
vi.mock("@calcom/prisma/zod-utils", () => ({ userMetadata: { parse: () => ({}) } }));
vi.mock("@calcom/lib/constants", () => ({ IS_STRIPE_ENABLED: false, WEBAPP_URL: "https://app.test" }));
vi.mock("@calcom/dayjs", () => ({ default: () => ({ isBefore: () => false }) }));
vi.mock("@calcom/features/onboarding/lib/onboarding-path.service", () => ({
  OnboardingPathService: { getGettingStartedPath: async () => "/getting-started" },
}));
vi.mock("@calcom/features/auth/lib/verifiedSignInUrl", () => ({ buildVerifiedSignInUrl: (a: unknown) => signIn(a) }));
vi.mock("@lib/tw-invite", () => ({ joinInvitedOrg: (a: unknown) => joinInvitedOrg(a) }));

vi.mock("@lib/tw-welcome-email", () => ({ sendWelcomeEmailOnce: (a: unknown) => welcome(a) }));

import { handler } from "./verify-email";

const run = async (query: Record<string, string>) => {
  const res = { redirect: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  await handler({ query } as never, res as never);
  return res.redirect.mock.calls[0]?.[0] as string;
};

describe("verify-email redirect (J9 / J1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findToken.mockResolvedValue({ id: 1, identifier: "a@b.co", expires: new Date() });
    signIn.mockImplementation(async ({ callbackUrl }: { callbackUrl: string }) => `signin?cb=${callbackUrl}`);
  });

  it("self-serve user who has not onboarded keeps the onboarding path", async () => {
    findUser.mockResolvedValue({ id: 5, email: "a@b.co", metadata: {}, completedOnboarding: false });
    expect(await run({ token: "t" })).toBe("signin?cb=https://app.test/getting-started");
  });

  it("self-serve user who has onboarded lands on event types", async () => {
    findUser.mockResolvedValue({ id: 5, email: "a@b.co", metadata: {}, completedOnboarding: true });
    expect(await run({ token: "t" })).toBe("signin?cb=https://app.test/event-types");
  });

  it("invitee skips onboarding and lands on event types", async () => {
    findUser.mockResolvedValue({ id: 5, email: "a@b.co", metadata: {}, completedOnboarding: false });
    joinInvitedOrg.mockResolvedValue(true);
    expect(await run({ token: "t", inviteToken: "i" })).toBe("signin?cb=https://app.test/event-types");
  });

  it("sends the welcome email once the account email is verified, with the user's locale", async () => {
    findUser.mockResolvedValue({ id: 5, email: "a@b.co", name: "A", locale: "ar", metadata: {}, completedOnboarding: true });
    await run({ token: "t" });
    expect(welcome).toHaveBeenCalledWith({ id: 5, name: "A", email: "a@b.co", locale: "ar" });
  });
});
