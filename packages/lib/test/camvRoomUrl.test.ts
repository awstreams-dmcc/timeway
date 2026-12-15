import { describe, expect, it } from "vitest";

import { camvRoomUrlForBooking, successPageMeetingUrl, roomNameForBooking } from "../camvRoomUrl";

describe("camvRoomUrlForBooking (CO.3-2)", () => {
  it("builds the camv.co room URL with hq=true", () => {
    expect(roomNameForBooking("abc")).toBe("tw-abc");
    expect(camvRoomUrlForBooking("abc")).toBe("https://camv.co/rooms/tw-abc?hq=true");
  });
  it("never emits the legacy /video/ stub", () => {
    expect(camvRoomUrlForBooking("abc")).not.toContain("/video/");
  });
});

describe("successPageMeetingUrl", () => {
  it("uses the Camv room for camv bookings, overriding a stale stored /video url", () => {
    expect(
      successPageMeetingUrl({
        location: "integrations:camv",
        uid: "abc",
        storedVideoCallUrl: "https://timeway.co/video/abc",
      })
    ).toBe("https://camv.co/rooms/tw-abc?hq=true");
  });
  it("keeps the stored url for other providers", () => {
    expect(successPageMeetingUrl({ location: "integrations:zoom", uid: "abc", storedVideoCallUrl: "https://z/1" })).toBe("https://z/1");
  });
});
