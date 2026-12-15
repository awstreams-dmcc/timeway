/**
 * Single source of truth for the Camv meeting URL of a Timeway booking (CO.3-2).
 * Every surface (booking page, confirmation/reminder email, ICS, calendar event,
 * success page) calls camvRoomUrlForBooking; the legacy <app>/video/<uid> route only
 * redirects to it.
 */
export const CAMV_LOCATION_TYPE = "integrations:camv";
export const CAMV_VIDEO_TYPE = "livekit_video";

const camvBaseUrl = (): string => process.env.CAMV_BASE_URL || "https://camv.co";

export function roomNameForBooking(bookingUid: string): string {
  return `tw-${bookingUid}`;
}

/** hq=true: real bookings default to the higher-quality preset. */
export function camvRoomUrlForBooking(bookingUid: string): string {
  return `${camvBaseUrl()}/rooms/${roomNameForBooking(bookingUid)}?hq=true`;
}

/** Meeting URL shown on the booking success page (Camv bookings never show the legacy stub). */
export function successPageMeetingUrl(args: {
  location?: string | null;
  uid?: string | null;
  storedVideoCallUrl?: string | null;
}): string | undefined {
  if (args.location === CAMV_LOCATION_TYPE && args.uid) return camvRoomUrlForBooking(args.uid);
  return args.storedVideoCallUrl || undefined;
}
