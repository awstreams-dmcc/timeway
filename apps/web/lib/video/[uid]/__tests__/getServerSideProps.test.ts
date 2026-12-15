import { describe, expect, it, vi } from "vitest";

const findBooking = vi.fn();
vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/features/bookings/repositories/BookingRepository", () => ({
  BookingRepository: class {
    findBookingIncludeCalVideoSettingsAndReferences = (...a: unknown[]) => findBooking(...a);
  },
}));

import { getServerSideProps } from "../getServerSideProps";

const ctx = (uid: string) => ({ query: { uid }, req: {}, res: {} }) as never;

describe("/video/<uid> legacy redirect (CO.3-2)", () => {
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
