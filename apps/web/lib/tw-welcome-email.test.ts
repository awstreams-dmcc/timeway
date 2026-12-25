import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateMany, send } = vi.hoisted(() => ({ updateMany: vi.fn(), send: vi.fn() }));
vi.mock("@calcom/prisma", () => ({ prisma: { user: { updateMany } } }));
vi.mock("@calcom/emails/auth-email-service", () => ({ sendWelcomeEmail: (a: unknown) => send(a) }));
vi.mock("@calcom/lib/logger", () => ({ default: { getSubLogger: () => ({ error: vi.fn() }) } }));

import { sendWelcomeEmailOnce } from "./tw-welcome-email";

const u = { id: 7, name: "N", email: "n@x.co", locale: "en" };
describe("sendWelcomeEmailOnce", () => {
  beforeEach(() => vi.clearAllMocks());
  it("claims then sends once with the Pro price from the CM table", async () => {
    updateMany.mockResolvedValueOnce({ count: 1 });
    expect(await sendWelcomeEmailOnce(u)).toEqual({ sent: true });
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: 7, welcomeEmailSentAt: null });
    expect(send.mock.calls[0][0].proPrice.amountMinor).toBe(2900);
  });
  it("sends nothing when already claimed (existing user / repeat click)", async () => {
    updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await sendWelcomeEmailOnce(u)).toEqual({ sent: false, reason: "already_sent" });
    expect(send).not.toHaveBeenCalled();
  });
  it("releases the claim and does not throw when the send fails", async () => {
    updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 1 });
    send.mockRejectedValueOnce(new Error("smtp"));
    expect(await sendWelcomeEmailOnce(u)).toEqual({ sent: false, reason: "error" });
    expect(updateMany.mock.calls[1][0].data).toEqual({ welcomeEmailSentAt: null });
  });
});
