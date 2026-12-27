import type { CalendarEvent } from "@calcom/types/Calendar";

/**
 * Title shown in attendee cancellation emails.
 *
 * `calEvent.title` is the booking title, already composed once at booking time by getEventName
 * ("Consultation between A and B", or the custom event name). It must not be passed to getEventName
 * again as `eventType`, which wraps it in "{eventType} between {host} and {attendee}" a second time.
 */
export function getCancelledEmailTitle(calEvent: Pick<CalendarEvent, "title">): string {
  return calEvent.title;
}
