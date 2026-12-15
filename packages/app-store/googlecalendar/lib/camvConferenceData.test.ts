import { describe, expect, it } from "vitest";

import { camvConferenceData } from "./CalendarService";

describe("camvConferenceData (J3-3)", () => {
  it("fills the conferencing field with the Camv room URL for Camv bookings", () => {
    const data = camvConferenceData({ location: "integrations:camv", uid: "abc123XYZ" } as never);
    expect(data?.entryPoints?.[0]?.uri).toBe("https://camv.co/rooms/tw-abc123XYZ?hq=true");
    expect(data?.entryPoints?.[0]?.entryPointType).toBe("video");
    expect(data?.conferenceSolution?.name).toBe("Camv");
  });
  it("is absent for other locations", () => {
    expect(camvConferenceData({ location: "integrations:zoom", uid: "abc123XYZ" } as never)).toBeUndefined();
    expect(camvConferenceData({ location: "https://example.com", uid: "x" } as never)).toBeUndefined();
  });
});
