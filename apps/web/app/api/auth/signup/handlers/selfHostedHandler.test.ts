import type { Mock } from "vitest";
import { vi } from "vitest";

import {
  prismaMock,
  resetPrismaMock,
} from "@calcom/features/auth/signup/handlers/__tests__/mocks/prisma.mocks";
import {
  createMockTeam,
  createMockFoundToken,
} from "@calcom/features/auth/signup/handlers/__tests__/mocks/signup.factories";
import type { SignupBody } from "@calcom/features/auth/signup/handlers/__tests__/mocks/signup.factories";

const mockFindTokenByToken: Mock = vi.fn();
const mockValidateAndGetCorrectedUsernameForTeam: Mock = vi.fn();

vi.mock("next/server", async () => {
  const { createNextServerMock } = await import(
    "@calcom/features/auth/signup/handlers/__tests__/mocks/next.mocks"
  );
  return createNextServerMock();
});
vi.mock("@calcom/prisma", async () => {
  const { createPrismaMock } = await import(
    "@calcom/features/auth/signup/handlers/__tests__/mocks/prisma.mocks"
  );
  return createPrismaMock();
});
vi.mock("@calcom/prisma/client", async () => {
  const { createPrismaMock } = await import(
    "@calcom/features/auth/signup/handlers/__tests__/mocks/prisma.mocks"
  );
  return createPrismaMock();
});
vi.mock("@calcom/lib/logger", () => ({
  default: { getSubLogger: () => ({ warn: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() }) },
}));
vi.mock("@calcom/lib/auth/hashPassword", () => ({ hashPassword: vi.fn().mockResolvedValue("hashed") }));
vi.mock("@calcom/lib/slugify", () => ({ default: vi.fn((s: string) => s.toLowerCase()) }));
vi.mock("@calcom/lib/constants", () => ({ IS_PREMIUM_USERNAME_ENABLED: false }));
vi.mock("@calcom/lib/server/username", () => ({
  isUsernameReservedDueToMigration: vi.fn().mockResolvedValue(false),
}));
const mockSendVerification: Mock = vi.fn();
vi.mock("@calcom/features/auth/lib/verifyEmail", () => ({
  sendEmailVerification: (...a: unknown[]) => mockSendVerification(...a),
}));
vi.mock("@calcom/features/auth/signup/utils/createOrUpdateMemberships", () => ({
  createOrUpdateMemberships: vi.fn(),
}));
vi.mock("@calcom/features/auth/signup/utils/validateUsername", () => ({
  validateAndGetCorrectedUsernameAndEmail: vi.fn().mockResolvedValue({ isValid: true, username: "testuser" }),
}));
vi.mock("@calcom/features/auth/signup/utils/organization", () => ({ joinAnyChildTeamOnOrgInvite: vi.fn() }));
vi.mock("@calcom/features/auth/signup/utils/prefillAvatar", () => ({ prefillAvatar: vi.fn() }));
vi.mock("@calcom/features/auth/signup/utils/token", async (importOriginal) => ({
  tokenIdentifierMatchesEmail: (await importOriginal<typeof import("@calcom/features/auth/signup/utils/token")>())
    .tokenIdentifierMatchesEmail,
  findTokenByToken: (...args: unknown[]) => mockFindTokenByToken(...args),
  throwIfTokenExpired: vi.fn(),
  validateAndGetCorrectedUsernameForTeam: (...args: unknown[]) =>
    mockValidateAndGetCorrectedUsernameForTeam(...args),
}));

const mockJoinInvitedOrg: Mock = vi.fn();
vi.mock("@lib/tw-invite", () => ({ joinInvitedOrg: (...a: unknown[]) => mockJoinInvitedOrg(...a) }));
vi.mock("@calcom/lib/server/tw-org-scope/personalOrg", () => ({ provisionPersonalOrg: vi.fn().mockResolvedValue("org") }));

// Import after mocks
import handler from "./selfHostedHandler";
import { runP2002TestSuite } from "@calcom/features/auth/signup/handlers/__tests__/p2002.test-suite";

function callHandler(body: SignupBody): ReturnType<typeof handler> {
  return handler(body as unknown as Record<string, string>);
}

runP2002TestSuite("selfHostedHandler", callHandler, () => {
  vi.clearAllMocks();
  resetPrismaMock();
  mockFindTokenByToken.mockResolvedValue(createMockFoundToken());
  mockValidateAndGetCorrectedUsernameForTeam.mockResolvedValue("testuser");
  prismaMock.team.findUnique.mockResolvedValue(createMockTeam() as never);
  prismaMock.verificationToken.delete.mockResolvedValue({} as never);
}, (identifier) => mockFindTokenByToken.mockResolvedValue(createMockFoundToken({ identifier })));

import { describe, expect, it } from "vitest";
import { createSignupBody } from "@calcom/features/auth/signup/handlers/__tests__/mocks/signup.factories";

describe("selfHostedHandler org invite", () => {
  const setup = () => {
    vi.clearAllMocks();
    resetPrismaMock();
    prismaMock.user.create.mockResolvedValue({ id: 77 } as never);
  };
  it("verification on: the invite token rides the verification link, membership waits for verify", async () => {
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    await callHandler({ ...createSignupBody(), inviteToken: "tok" } as SignupBody);
    expect(mockSendVerification).toHaveBeenCalledWith(expect.objectContaining({ extraParams: { inviteToken: "tok" } }));
    expect(mockJoinInvitedOrg).not.toHaveBeenCalled();
  });
  it("verification off: the invitee joins the org at sign-up", async () => {
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: true });
    const body = createSignupBody();
    await callHandler({ ...body, inviteToken: "tok" } as SignupBody);
    expect(mockJoinInvitedOrg).toHaveBeenCalledWith({ token: "tok", userId: 77, email: expect.any(String) });
  });
  it("J9: stores the typed name, else the email local part, never blank", async () => {
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    await callHandler({ ...createSignupBody(), name: "  Dana Lee " } as SignupBody);
    expect(prismaMock.user.create.mock.calls.at(-1)?.[0].data.name).toBe("Dana Lee");
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    const body = { ...createSignupBody(), email: "Pat.Smith@Example.com" } as SignupBody;
    await callHandler(body);
    expect(prismaMock.user.create.mock.calls.at(-1)?.[0].data.name).toBe("pat.smith");
  });
  it("J9: stores the browser time zone; ignores an invalid one", async () => {
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    await callHandler({ ...createSignupBody(), timeZone: "Asia/Dubai" } as SignupBody);
    expect(prismaMock.user.create.mock.calls.at(-1)?.[0].data.timeZone).toBe("Asia/Dubai");
    const sched = (prismaMock.user.create.mock.calls.at(-1)?.[0].data as { schedules: { create: { timeZone?: string } } })
      .schedules.create;
    expect(sched.timeZone).toBe("Asia/Dubai");
    setup();
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    await callHandler({ ...createSignupBody(), timeZone: "Not/AZone" } as SignupBody);
    expect(prismaMock.user.create.mock.calls.at(-1)?.[0].data.timeZone).toBeUndefined();
  });
  it("J9: the created schedule becomes the user's default", async () => {
    setup();
    prismaMock.user.create.mockResolvedValue({ id: 77, schedules: [{ id: 5 }] } as never);
    mockSendVerification.mockResolvedValue({ ok: true, skipped: false });
    await callHandler(createSignupBody() as SignupBody);
    expect(prismaMock.user.update).toHaveBeenCalledWith({ where: { id: 77 }, data: { defaultScheduleId: 5 } });
  });
});
