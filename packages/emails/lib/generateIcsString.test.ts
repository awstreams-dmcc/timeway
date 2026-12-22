import { describe, expect, vi } from "vitest";

import { EMAIL_FROM_NAME, ORGANIZER_EMAIL_EXEMPT_DOMAINS, WEBAPP_URL } from "@calcom/lib/constants";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { ErrorWithCode } from "@calcom/lib/errors";
import { buildCalendarEvent, buildPerson } from "@calcom/lib/test/builder";
import { buildVideoCallData } from "@calcom/lib/test/builder";
import type { CalendarEvent } from "@calcom/types/Calendar";
import { test } from "@calcom/testing/lib/fixtures/fixtures";

import generateIcsString, { getIcsOrganizerEmail } from "./generateIcsString";
import { toLocalIcsDateTime } from "./icsTimezone";

const assertHasIcsString = (icsString: string | undefined) => {
  if (!icsString) throw new Error("icsString is undefined");

  expect(icsString).toBeDefined();

  return icsString;
};

const testIcsStringContains = ({
  icsString: rawIcsString,
  event,
  status,
}: {
  icsString: string;
  event: CalendarEvent;
  status: string;
}) => {
  const tz = event.organizer.timeZone;
  const DTSTART = `;TZID=${tz}:${toLocalIcsDateTime(tz, event.startTime)}`;
  const DTEND = `;TZID=${tz}:${toLocalIcsDateTime(tz, event.endTime)}`;
  const icsString = rawIcsString.replace(/\r\n[ \t]/g, "");
  const isOrganizerExempt = ORGANIZER_EMAIL_EXEMPT_DOMAINS?.split(",")
    .filter((domain) => domain.trim() !== "")
    .some((domain) => event.organizer.email.toLowerCase().endsWith(domain.toLowerCase()));
  expect(icsString).toEqual(expect.stringContaining(`UID:${event.iCalUID}`));
  // Sometimes the deeply equal stringMatching error appears. Don't want to add flakey tests
  // expect(icsString).toEqual(expect.stringContaining(`SUMMARY:${event.title}`));
  expect(icsString).toEqual(expect.stringContaining(`DTSTART${DTSTART}`));
  expect(icsString).toEqual(
    expect.stringContaining(`ORGANIZER;CN=${EMAIL_FROM_NAME}:mailto:${getIcsOrganizerEmail()}`)
  );
  // J3-4: the organizer shows as "Timeway", not the host name or "Time Way".
  expect(EMAIL_FROM_NAME).toBe("Timeway");
  expect(icsString).toContain("ORGANIZER;CN=Timeway:");
  if (event.hideOrganizerEmail && !isOrganizerExempt) {
    expect(icsString).not.toEqual(expect.stringContaining(`mailto:${event.organizer.email}`));
  } else {
    expect(icsString).toEqual(
      expect.stringContaining(
        `ATTENDEE;RSVP=FALSE;ROLE=CHAIR;PARTSTAT=ACCEPTED;CN=${event.organizer.name}:mailto:${event.organizer.email}`
      )
    );
  }
  expect(icsString).toEqual(expect.stringContaining(`DTEND${DTEND}`));
  expect(icsString).toEqual(expect.stringContaining(`STATUS:${status}`));
  expect(icsString).toEqual(
    expect.stringContaining(`METHOD:${status === "CANCELLED" ? "CANCEL" : "REQUEST"}`)
  );
  //   Getting an error expected icsString to deeply equal stringMatching
  //   for (const attendee of event.attendees) {
  //     expect(icsString).toEqual(
  //       expect.stringMatching(
  //         `RSVP=TRUE;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=${attendee.name}:mailto:${attendee.email}`
  //       )
  //     );
  //   }
};

describe("generateIcsString", () => {
  describe("booking actions", () => {
    test("when bookingAction is Create", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });

      const status = "CONFIRMED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      const assertedIcsString = assertHasIcsString(icsString);

      testIcsStringContains({ icsString: assertedIcsString, event, status });
    });
    test("when bookingAction is Cancel", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });
      const status = "CANCELLED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      const assertedIcsString = assertHasIcsString(icsString);

      testIcsStringContains({ icsString: assertedIcsString, event, status });
    });
    test("when bookingAction is Reschedule", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });
      const status = "CONFIRMED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      const assertedIcsString = assertHasIcsString(icsString);

      testIcsStringContains({ icsString: assertedIcsString, event, status });
    });
    test("when bookingAction is RequestReschedule", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });
      const status = "CANCELLED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      const assertedIcsString = assertHasIcsString(icsString);

      testIcsStringContains({ icsString: assertedIcsString, event, status });
    });
  });
  describe("set location", () => {
    test("Location is a video link", () => {
      const videoCallData = buildVideoCallData();
      const event = buildCalendarEvent(
        {
          iCalSequence: 0,
          attendees: [buildPerson()],
          videoCallData,
        },
        true
      );
      const status = "CANCELLED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      assertHasIcsString(icsString);

      expect(icsString).toEqual(expect.stringContaining(`LOCATION:${videoCallData.url}`));
    });
    // Could be custom link, address, or phone number
    test("Location is a string", () => {
      const event = buildCalendarEvent(
        {
          iCalSequence: 0,
          attendees: [buildPerson()],
          location: "+1234567890",
        },
        true
      );
      const status = "CANCELLED";

      const icsString = generateIcsString({
        event: event,
        status,
      });

      assertHasIcsString(icsString);

      expect(icsString).toEqual(expect.stringContaining(`LOCATION:${event.location}`));
    });
  });
  describe("error handling", () => {
    test("throws ErrorWithCode.BadRequest when ics library returns ValidationError", async () => {
      // Mock the ics library to return a ValidationError
      const ics = await import("ics");
      const createEventSpy = vi.spyOn(ics, "createEvent");

      // Simulate a Yup ValidationError (which has name: "ValidationError")
      const validationError = {
        name: "ValidationError",
        message: "attendees[0].email must be a valid email",
        errors: ["attendees[0].email must be a valid email"],
      };

      createEventSpy.mockReturnValueOnce({
        error: validationError as unknown as Error,
        value: undefined,
      });

      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });

      expect(() =>
        generateIcsString({
          event,
          status: "CONFIRMED",
        })
      ).toThrow(ErrorWithCode);

      try {
        generateIcsString({
          event,
          status: "CONFIRMED",
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ErrorWithCode);
        expect((error as ErrorWithCode).code).toBe(ErrorCode.BadRequest);
        expect((error as ErrorWithCode).message).toBe("attendees[0].email must be a valid email");
      }

      createEventSpy.mockRestore();
    });

    test("re-throws non-ValidationError errors as-is", async () => {
      const ics = await import("ics");
      const createEventSpy = vi.spyOn(ics, "createEvent");

      // Simulate a different type of error
      const genericError = new Error("Some other error");

      createEventSpy.mockReturnValueOnce({
        error: genericError,
        value: undefined,
      });

      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });

      expect(() =>
        generateIcsString({
          event,
          status: "CONFIRMED",
        })
      ).toThrow(genericError);

      createEventSpy.mockRestore();
    });

    test("returns ics string when there is no error", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
      });

      const icsString = generateIcsString({
        event,
        status: "CONFIRMED",
      });

      expect(icsString).toBeDefined();
      expect(typeof icsString).toBe("string");
    });
  });
  describe("LOCATION never a raw integrations:* key (TW-ICS-1a)", () => {
    const unfoldedLocation = (ics: string) =>
      ics
        .replace(/\r?\n[ \t]/g, "")
        .split(/\r?\n/)
        .find((l) => l.startsWith("LOCATION:"));

    test("camv booking without videoCallData (email attachment path) -> camv room URL", () => {
      const event = buildCalendarEvent({
        uid: "abc123XYZ",
        iCalSequence: 0,
        attendees: [buildPerson()],
        location: "integrations:camv",
        videoCallData: undefined,
      });
      const icsString = assertHasIcsString(generateIcsString({ event, status: "CONFIRMED" }));
      expect(unfoldedLocation(icsString)).toBe("LOCATION:https://camv.co/rooms/tw-abc123XYZ?hq=true");
    });

    test("camv booking with livekit_video videoCallData -> that URL", () => {
      const event = buildCalendarEvent({
        uid: "abc123XYZ",
        iCalSequence: 0,
        attendees: [buildPerson()],
        location: "integrations:camv",
        videoCallData: buildVideoCallData({
          type: "livekit_video",
          url: `${WEBAPP_URL}/video/abc123XYZ`,
        }),
      });
      const icsString = assertHasIcsString(generateIcsString({ event, status: "CONFIRMED" }));
      expect(unfoldedLocation(icsString)).toBe("LOCATION:https://camv.co/rooms/tw-abc123XYZ?hq=true");
    });

    test("other integration key without a URL -> provider label, not the key", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        attendees: [buildPerson()],
        location: "integrations:zoom",
        videoCallData: undefined,
      });
      const icsString = assertHasIcsString(generateIcsString({ event, status: "CONFIRMED" }));
      expect(icsString).not.toContain("integrations:");
      expect(unfoldedLocation(icsString)).toBe("LOCATION:Zoom");
    });
  });

  describe("person with a null name (t_c439e921)", () => {
    test("host and attendee with name null still produce an ICS (no ValidationError)", () => {
      const event = buildCalendarEvent({
        iCalSequence: 0,
        organizer: { ...buildPerson(), name: null as unknown as string, email: "host-null@example.com" },
        attendees: [{ ...buildPerson(), name: null as unknown as string, email: "guest-null@example.com" }],
        location: null,
      });
      const icsString = assertHasIcsString(generateIcsString({ event, status: "CONFIRMED" }));
      // ICS folds lines at 75 octets; unfold before matching.
      const unfolded = icsString.replace(/\r?\n[ \t]/g, "");
      expect(unfolded).toContain("CN=host-null:mailto:host-null@example.com");
      expect(unfolded).toContain("CN=guest-null:mailto:guest-null@example.com");
    });
  });
});
