import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@calcom/prisma", () => ({ prisma: { verificationToken: { create: (a: unknown) => create(a) } } }));
vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.example.test" }));

import { buildVerifiedSignInUrl, hashEmailSignInToken } from "./verifiedSignInUrl";

describe("buildVerifiedSignInUrl (J9: verify link signs in)", () => {
  beforeEach(() => {
    create.mockReset();
    process.env.NEXTAUTH_SECRET = "s3cret";
  });

  it("stores the next-auth hash of a one-time token and returns the email callback URL", async () => {
    const url = await buildVerifiedSignInUrl({
      email: "New.User@Example.com",
      callbackUrl: "https://app.example.test/event-types",
    });
    const u = new URL(url as string);
    expect(u.origin + u.pathname).toBe("https://app.example.test/api/auth/callback/email");
    expect(u.searchParams.get("callbackUrl")).toBe("https://app.example.test/event-types");
    expect(u.searchParams.get("email")).toBe("new.user@example.com");
    const raw = u.searchParams.get("token") as string;
    const stored = create.mock.calls[0][0].data;
    expect(stored.identifier).toBe("new.user@example.com");
    expect(stored.token).toBe(createHash("sha256").update(`${raw}s3cret`).digest("hex"));
    expect(stored.token).not.toBe(raw);
    expect(stored.expires.getTime()).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1000);
    expect(stored.expires.getTime()).toBeGreaterThan(Date.now());
  });

  it("returns null and writes nothing without an auth secret", async () => {
    delete process.env.NEXTAUTH_SECRET;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await buildVerifiedSignInUrl({ email: "a@b.co", callbackUrl: "/x" })).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("NEXTAUTH_SECRET is unset"));
    warn.mockRestore();
  });

  it("hash matches next-auth's token+secret sha256", () => {
    expect(hashEmailSignInToken("t", "s")).toBe(createHash("sha256").update("ts").digest("hex"));
  });
});
