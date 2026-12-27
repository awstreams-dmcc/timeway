import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { getEventName } from "@calcom/features/eventtypes/lib/eventNaming";

import { getCancelledEmailTitle } from "./cancelledEmailTitle";

const t = ((key: string, o: Record<string, string>) =>
  key === "event_between_users" ? `${o.eventName} between ${o.host} and ${o.attendeeName}` : key) as TFunction;

describe("getCancelledEmailTitle", () => {
  it("shows the 'between ... and ...' phrase exactly once", () => {
    // booking title as composed at booking time
    const bookingTitle = getEventName({
      attendeeName: "Day A J8",
      eventType: "Consultation",
      host: "AWstreams QA",
      eventDuration: 30,
      t,
    });
    const title = getCancelledEmailTitle({ title: bookingTitle });
    expect(title).toBe("Consultation between AWstreams QA and Day A J8");
    expect(title.match(/ between .* and /g)).toHaveLength(1);
    expect(title.split("between")).toHaveLength(2);
  });

  it("regression: re-wrapping the composed title through getEventName duplicates the phrase", () => {
    const composed = "Consultation between AWstreams QA and Day A J8";
    const rewrapped = getEventName({
      attendeeName: "Day A J8",
      eventType: composed,
      host: "AWstreams QA",
      eventDuration: 30,
      t,
    });
    expect(rewrapped.split("between").length - 1).toBe(2); // the old bug
    expect(getCancelledEmailTitle({ title: composed }).split("between").length - 1).toBe(1);
  });
});
