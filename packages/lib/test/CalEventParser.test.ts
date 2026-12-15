import { faker } from "@faker-js/faker";
import { describe, expect, it, vi } from "vitest";

import {
  getLocation,
  getPublicVideoCallUrl,
  getVideoCallPassword,
  getVideoCallUrlFromCalEvent,
} from "../CalEventParser";
import { buildCalendarEvent, buildVideoCallData } from "./builder";

vi.mock("@calcom/lib/constants", () => ({
  WEBAPP_URL: "http://localhost:3000",
  APP_NAME: "Cal.diy",
}));

vi.mock("short-uuid", () => ({
  __esModule: true,
  default: () => ({ fromUUID: () => "FAKE_UUID" }),
}));

describe("getLocation", () => {
  it("should return a meetingUrl for video call meetings", () => {
    const calEvent = buildCalendarEvent({
      videoCallData: buildVideoCallData({
        type: "daily_video",
      }),
    });

    expect(getLocation(calEvent)).toEqual(getVideoCallUrlFromCalEvent(calEvent));
  });
  it("should return an integration provider name from event", () => {
    const provideName = "Cal.diy";
    const calEvent = buildCalendarEvent({
      videoCallData: undefined,
      location: `integrations:${provideName}`,
    });

    expect(getLocation(calEvent)).toEqual(provideName);
  });
  it("should return a real-world location from event", () => {
    const calEvent = buildCalendarEvent({
      videoCallData: undefined,
      location: faker.address.streetAddress(true),
    });

    expect(getLocation(calEvent)).toEqual(calEvent.location);
  });
});

const CAMV_URL = "https://camv.co/rooms/tw-abc123XYZ?hq=true";

describe("Camv public room URL (J3-3, CO.3-2)", () => {
  it("ignores a stale stored /video/<uid> url on a livekit_video reference (reminders for old bookings)", () => {
    const calEvent = buildCalendarEvent({
      uid: "abc123XYZ",
      location: "integrations:camv",
      videoCallData: buildVideoCallData({ type: "livekit_video", url: "https://timeway.co/video/abc123XYZ" }),
    });
    expect(getVideoCallUrlFromCalEvent(calEvent)).toBe(CAMV_URL);
  });
  it("is available before any videoCallData exists, so the first confirmation never shows a bare label", () => {
    const calEvent = buildCalendarEvent({ uid: "abc123XYZ", videoCallData: undefined, location: "integrations:camv" });
    expect(getVideoCallUrlFromCalEvent(calEvent)).toBe(CAMV_URL);
    expect(getLocation(calEvent)).toBe(CAMV_URL);
    expect(CAMV_URL).toBe("https://camv.co/rooms/tw-abc123XYZ?hq=true");
  });
  it("falls back to the public URL when the video reference has an empty url", () => {
    const calEvent = buildCalendarEvent({
      uid: "abc123XYZ",
      location: "integrations:camv",
      videoCallData: buildVideoCallData({ type: "livekit_video", url: "" }),
    });
    expect(getVideoCallUrlFromCalEvent(calEvent)).toBe(CAMV_URL);
  });
  it("keeps the same URL after reschedule (derived from the booking uid, not the slot)", () => {
    const first = buildCalendarEvent({ uid: "abc123XYZ", location: "integrations:camv", videoCallData: undefined });
    const resched = { ...first, startTime: "2027-01-01T10:00:00Z", endTime: "2027-01-01T10:30:00Z" };
    expect(getVideoCallUrlFromCalEvent(resched)).toBe(getVideoCallUrlFromCalEvent(first));
  });
});

describe("getVideoCallUrl", () => {
  it("should return an app public url instead of meeting url for daily call meetings", () => {
    const calEvent = buildCalendarEvent({
      videoCallData: buildVideoCallData({
        type: "daily_video",
      }),
    });

    expect(getVideoCallUrlFromCalEvent(calEvent)).toEqual(getPublicVideoCallUrl(calEvent.uid));
  });
});

describe("getVideoCallPassword", () => {
  it("should return an empty password for daily call meetings", () => {
    const calEvent = buildCalendarEvent({
      videoCallData: buildVideoCallData({
        type: "daily_video",
      }),
    });

    expect(getVideoCallPassword(calEvent.videoCallData)).toEqual("");
  });
  it("should return original password for other video call meetings", () => {
    const calEvent = buildCalendarEvent();

    expect(calEvent?.videoCallData?.type).not.toBe("daily_video");
    expect(getVideoCallPassword(calEvent.videoCallData)).toEqual(calEvent?.videoCallData?.password);
  });
});
