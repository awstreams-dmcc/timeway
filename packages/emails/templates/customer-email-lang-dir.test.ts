import { buildCalendarEvent, buildPerson } from "@calcom/lib/test/builder";
import type { CalendarEvent, Person } from "@calcom/types/Calendar";
import { describe, expect, it } from "vitest";
import AttendeeCancelledEmail from "./attendee-cancelled-email";
import AttendeeRescheduledEmail from "./attendee-rescheduled-email";
import AttendeeScheduledEmail from "./attendee-scheduled-email";
import { AttendeeBookingReminderEmail } from "./booking-reminder-email";

const translate = ((key: string) => key) as unknown as Person["language"]["translate"];
const attendee = (locale: string): Person =>
  buildPerson({
    name: "Guest",
    email: "guest@example.com",
    timeZone: "Asia/Dubai",
    language: { locale, translate },
  });
const event = (a: Person): CalendarEvent =>
  buildCalendarEvent(
    {
      title: "Intro call",
      startTime: "2026-03-08T14:00:00.000Z",
      endTime: "2026-03-08T14:30:00.000Z",
      organizer: buildPerson({ name: "Host", email: "host@example.com", timeZone: "Asia/Dubai" }),
      attendees: [a],
    },
    true
  );

const root = (html: string) => html.match(/<html[^>]*>/)?.[0] ?? "";

const cases = [
  ["confirmation", (c: CalendarEvent, a: Person) => new AttendeeScheduledEmail(c, a)],
  ["reminder", (c: CalendarEvent, a: Person) => new AttendeeBookingReminderEmail(c, a, 1440)],
  ["reschedule", (c: CalendarEvent, a: Person) => new AttendeeRescheduledEmail(c, a)],
  ["cancel", (c: CalendarEvent, a: Person) => new AttendeeCancelledEmail(c, a)],
] as const;

describe.each(cases)("customer %s email html lang/dir", (_name, make) => {
  it("ar -> lang=ar dir=rtl", async () => {
    const a = attendee("ar");
    const c = event(a);
    const html = await make(c, a).getHtml(c, a);
    expect(root(html)).toContain('lang="ar"');
    expect(root(html)).toContain('dir="rtl"');
  });

  it("en -> lang=en dir=ltr", async () => {
    const a = attendee("en");
    const c = event(a);
    const html = await make(c, a).getHtml(c, a);
    expect(root(html)).toContain('lang="en"');
    expect(root(html)).toContain('dir="ltr"');
    expect(root(html)).not.toContain('dir="rtl"');
  });
});
