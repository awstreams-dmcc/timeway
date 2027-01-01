import { describe, expect, it, vi } from "vitest";

// Unlike route.test.ts, withTwPlatformJob is NOT mocked here: importing the route runs the real wrapper,
// which throws `TW-T9: unlisted platform reason` when the route's reason is missing from
// TW_UNATTENDED_PLATFORM_REASONS (t_5ba9ae30 review, gosi-agent[bot]).
vi.mock("app/api/defaultResponderForAppDir", () => ({ defaultResponderForAppDir: (h: unknown) => h }));
vi.mock("@calcom/prisma", () => ({ default: {} }));
vi.mock("@calcom/features/tw-whatsapp/attendeeEmail", () => ({ replacePlaceholderAttendeeEmail: vi.fn() }));

describe("booking-attendee route with the real platform wrapper", () => {
  it("loads without TW-T9 unlisted platform reason and exports POST", async () => {
    const mod = await import("../route");
    expect(typeof mod.POST).toBe("function");
  });

});
