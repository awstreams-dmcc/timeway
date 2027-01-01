import { PLACEHOLDER_ATTENDEE_EMAIL } from "./sender";

// Shared by the WhatsApp email-reply path (t_0d0c93e6) and the SalesOS booking-attendee receiver (t_5ba9ae30).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PrismaLike = any;

export type ReplaceOutcome = "replaced" | "already" | "not_found" | "not_placeholder";

export async function replacePlaceholderAttendeeEmail(
  prisma: PrismaLike,
  uid: string,
  email: string
): Promise<ReplaceOutcome> {
  const b = await prisma.booking.findUnique({
    where: { uid },
    select: {
      id: true,
      title: true,
      description: true,
      startTime: true,
      endTime: true,
      uid: true,
      iCalUID: true,
      iCalSequence: true,
      location: true,
      userPrimaryEmail: true,
      destinationCalendar: true,
      user: { select: { name: true, email: true, timeZone: true, locale: true, destinationCalendar: true } },
      eventType: {
        select: {
          title: true,
          hideOrganizerEmail: true,
          recurringEvent: true,
          seatsPerTimeSlot: true,
          seatsShowAttendees: true,
          customReplyToEmail: true,
        },
      },
      attendees: {
        select: { id: true, name: true, email: true, timeZone: true, locale: true },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!b?.user || !b.attendees[0]) return "not_found";
  if (b.attendees[0].email.toLowerCase() === email.toLowerCase()) return "already";
  // Only the placeholder is ever replaced (a real attendee address is never overwritten), and the claim is
  // atomic: of two concurrent replies exactly one wins, so the invite goes out at most once per booking.
  const claim = await prisma.attendee.updateMany({
    where: { id: b.attendees[0].id, email: PLACEHOLDER_ATTENDEE_EMAIL },
    data: { email },
  });
  if (claim.count !== 1) return "not_placeholder";
  const revert = () =>
    prisma.attendee
      .updateMany({ where: { id: b.attendees[0].id, email }, data: { email: PLACEHOLDER_ATTENDEE_EMAIL } })
      .catch((revertErr: unknown) => {
        // A failed revert leaves an address that never received the invite and blocks any retry: must be visible.
        console.error(
          `tw-wa-email revert_failed ${JSON.stringify({ bookingUid: uid, attendeeId: b.attendees[0].id, error: revertErr instanceof Error ? revertErr.message : String(revertErr) })}`
        );
      });
  try {
    const videoUrl = `https://camv.co/rooms/tw-${uid}?hq=true`;
    const { buildCalEventFromBooking } = await import("@calcom/lib/buildCalEventFromBooking");
    const { sendAttendeeInviteEmail } = await import("@calcom/emails/email-manager");
    const evt = await buildCalEventFromBooking({
      booking: {
        ...b,
        attendees: [{ ...b.attendees[0], email }, ...b.attendees.slice(1)],
      } as unknown as Parameters<typeof buildCalEventFromBooking>[0]["booking"],
      organizer: {
        email: b.user.email,
        name: b.user.name,
        timeZone: b.user.timeZone,
        locale: b.user.locale,
      } as Parameters<typeof buildCalEventFromBooking>[0]["organizer"],
      location: videoUrl,
      conferenceCredentialId: null,
      organizationId: null,
    });
    await sendAttendeeInviteEmail(
      { ...evt, videoCallData: { type: "camv", id: `tw-${uid}`, password: "", url: videoUrl } } as never,
      email
    );
  } catch (err) {
    // Row only keeps the new address if the invite was actually sent.
    await revert();
    throw err;
  }
  return "replaced";
}
