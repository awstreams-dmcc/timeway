import { beforeEach, describe, expect, it, vi } from "vitest";

const findBooking = vi.fn();
vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/features/bookings/repositories/BookingRepository", () => ({
  BookingRepository: class {
    findBookingIncludeCalVideoSettingsAndReferences = (...a: unknown[]) => findBooking(...a);
  },
}));

const resolveOrg = vi.fn();
const runWithTwOrg = vi.fn((_org: string, fn: () => unknown) => fn());
vi.mock("@calcom/lib/server/tw-org-scope/public", () => ({
  publicLookupsForBookingUid: (uid: string) => [{ resolver: "booking_uid", keys: [uid] }],
  resolvePublicTwOrgFirst: (...a: unknown[]) => resolveOrg(...a),
}));
vi.mock("@calcom/prisma/tw-org-context", () => ({ runWithTwOrg: (o: string, f: () => unknown) => runWithTwOrg(o, f) }));

import { getServerSideProps } from "../getServerSideProps";

const ctx = (uid: string) => ({ query: { uid }, req: {}, res: {} }) as never;

describe("/video/<uid> legacy redirect (CO.3-2)", () => {
  beforeEach(() => {
    resolveOrg.mockResolvedValue("org-1");
    runWithTwOrg.mockClear();
  });
  it("J3-3: reads the booking inside the booking's org scope (forced RLS)", async () => {
    findBooking.mockResolvedValue({ uid: "u3", location: "integrations:camv", references: [] });
    await getServerSideProps(ctx("u3"));
    expect(runWithTwOrg).toHaveBeenCalledWith("org-1", expect.any(Function));
  });
  it("J3-3: unresolved uid still falls to no-meeting-found", async () => {
    resolveOrg.mockResolvedValue(null);
    findBooking.mockResolvedValue(null);
    const r = (await getServerSideProps(ctx("zzzzzzzzzzz"))) as { redirect: { destination: string } };
    expect(r.redirect.destination).toBe("/video/no-meeting-found");
    expect(runWithTwOrg).not.toHaveBeenCalled();
  });
  it("redirects a camv-location booking to the Camv room", async () => {
    findBooking.mockResolvedValue({ uid: "u1", location: "integrations:camv", references: [] });
    const r = (await getServerSideProps(ctx("u1"))) as { redirect: { destination: string } };
    expect(r.redirect.destination).toBe("https://camv.co/rooms/tw-u1?hq=true");
  });
  it("redirects a booking with a livekit_video reference even if location was changed", async () => {
    findBooking.mockResolvedValue({
      uid: "u2",
      location: "integrations:daily",
      references: [{ type: "livekit_video", meetingUrl: "https://timeway.co/video/u2" }],
    });
    const r = (await getServerSideProps(ctx("u2"))) as { redirect: { destination: string } };
    expect(r.redirect.destination).toBe("https://camv.co/rooms/tw-u2?hq=true");
  });
});
