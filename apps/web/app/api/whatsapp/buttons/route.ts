import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import process from "node:process";

import handleCancelBooking from "@calcom/features/bookings/lib/handleCancelBooking";
import { handleButtonEvent, verifyWebhookSignature } from "@calcom/features/tw-whatsapp/buttons";
import { whatsaffConfigFromEnv, whatsaffSend } from "@calcom/features/tw-whatsapp/sender";
import { configForOrg, loadOrgSender, type OrgWaSender } from "@calcom/features/tw-whatsapp/senderResolver";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { withTwPlatformJob } from "@calcom/lib/server/tw-org-scope/unattended";
import prisma from "@calcom/prisma";

// WC-TW-10a: Whatsaff forwards inbound WhatsApp messages here (INT-4 shape, signed with TW_WA_WEBHOOK_SECRET).
// Only tw: quick-reply payloads act; everything else is acknowledged and ignored. Synchronous, so the state
// change lands inside the inbound delivery (well under the 60 s target).

async function postHandler(request: NextRequest) {
  const raw = await request.text();
  if (
    !verifyWebhookSignature(
      raw,
      request.headers.get("x-webhook-signature-256"),
      process.env.TW_WA_WEBHOOK_SECRET
    )
  ) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }
  const payloadSecret = process.env.TW_WA_PAYLOAD_SECRET;
  if (!payloadSecret) return NextResponse.json({ status: "ignored", reason: "not_configured" });

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const cfg = whatsaffConfigFromEnv();
  // WC-TW-10b: replies go out from the number that sent the reminder (the org's own number when active),
  // so the attendee's tap opens the service window on that same number.
  let orgSender: OrgWaSender | null = null;
  const outcome = await handleButtonEvent(event, payloadSecret, {
    now: () => new Date(),
    findBooking: async (uid) => {
      const b = await prisma.booking.findUnique({
        where: { uid },
        select: {
          uid: true,
          twOrgId: true,
          status: true,
          endTime: true,
          metadata: true,
          responses: true,
          attendees: { select: { email: true, phoneNumber: true, locale: true }, orderBy: { id: "asc" } },
        },
      });
      if (!b) return null;
      orgSender = await loadOrgSender(prisma as unknown as Parameters<typeof loadOrgSender>[0], b.twOrgId);
      const responses = (b.responses ?? {}) as Record<string, unknown>;
      const phones = [
        ...b.attendees.map((a) => a.phoneNumber),
        typeof responses.attendeePhoneNumber === "string" ? responses.attendeePhoneNumber : null,
      ].filter((p): p is string => !!p);
      return {
        uid: b.uid,
        status: b.status,
        endTime: b.endTime,
        metadata: b.metadata,
        attendeePhones: phones,
        attendeeEmail: b.attendees[0]?.email ?? null,
        attendeeLocale: b.attendees[0]?.locale ?? null,
      };
    },
    // Conditional jsonb merge: two concurrent taps write one timestamp, other metadata keys survive.
    markConfirmed: async (uid, _meta, at) => {
      await prisma.$executeRaw`
        UPDATE "Booking"
        SET "metadata" = COALESCE("metadata", '{}'::jsonb) || jsonb_build_object('waConfirmedAt', ${at.toISOString()}::text)
        WHERE "uid" = ${uid} AND NOT (COALESCE("metadata", '{}'::jsonb) ? 'waConfirmedAt')`;
    },
    cancel: async (uid, attendeeEmail) => {
      try {
        await handleCancelBooking({
          bookingData: {
            uid,
            cancellationReason: "Cancelled via WhatsApp reminder",
            skipCancellationReasonValidation: true,
            ...(attendeeEmail ? { cancelledBy: attendeeEmail } : {}),
          },
          userId: -1,
          actionSource: "whatsapp_reminder",
        });
      } catch (e) {
        // A concurrent tap already cancelled it; the end state is what the attendee asked for.
        const refreshed = await prisma.booking.findUnique({ where: { uid }, select: { status: true } });
        if (refreshed?.status !== "CANCELLED") throw e;
      }
    },
    findBookingByContextWamid: async (wamid) => {
      // The reply's context.id is a wamid we recorded on the booking when we sent it (tw:<uid> ledger link).
      const b = await prisma.booking.findFirst({
        where: {
          endTime: { gt: new Date() },
          status: { notIn: ["CANCELLED", "REJECTED"] },
          metadata: { path: ["twWamids"], array_contains: [wamid] },
        },
        orderBy: { createdAt: "desc" },
        select: { uid: true, twOrgId: true, status: true, endTime: true, metadata: true, responses: true, attendees: { select: { email: true, phoneNumber: true, locale: true }, orderBy: { id: "asc" } } },
      });
      if (!b) return null;
      orgSender = await loadOrgSender(prisma as unknown as Parameters<typeof loadOrgSender>[0], b.twOrgId);
      const responses = (b.responses ?? {}) as Record<string, unknown>;
      return {
        uid: b.uid,
        status: b.status,
        endTime: b.endTime,
        metadata: b.metadata,
        attendeePhones: [
          ...b.attendees.map((a) => a.phoneNumber),
          typeof responses.attendeePhoneNumber === "string" ? responses.attendeePhoneNumber : null,
        ].filter((p): p is string => !!p),
        attendeeEmail: b.attendees[0]?.email ?? null,
        attendeeLocale: b.attendees[0]?.locale ?? null,
      };
    },
    replaceEmailAndResend: async (uid, email) => {
      const b = await prisma.booking.findUnique({
        where: { uid },
        select: {
          id: true, title: true, description: true, startTime: true, endTime: true, uid: true, iCalUID: true, iCalSequence: true,
          location: true, userPrimaryEmail: true, destinationCalendar: true,
          user: { select: { name: true, email: true, timeZone: true, locale: true, destinationCalendar: true } },
          eventType: { select: { title: true, hideOrganizerEmail: true, recurringEvent: true, seatsPerTimeSlot: true, seatsShowAttendees: true, customReplyToEmail: true } },
          attendees: { select: { id: true, name: true, email: true, timeZone: true, locale: true }, orderBy: { id: "asc" } },
        },
      });
      if (!b?.user || !b.attendees[0]) return false;
      const PLACEHOLDER = "info@awstreams.com";
      // Only the placeholder is ever replaced (a real attendee address is never overwritten), and the claim is
      // atomic: of two concurrent replies exactly one wins, so the invite goes out at most once per booking.
      const claim = await prisma.attendee.updateMany({ where: { id: b.attendees[0].id, email: PLACEHOLDER }, data: { email } });
      if (claim.count !== 1) return false;
      const revert = () =>
        prisma.attendee.updateMany({ where: { id: b.attendees[0].id, email }, data: { email: PLACEHOLDER } }).catch((revertErr: unknown) => {
          // A failed revert leaves an address that never received the invite and blocks any retry: must be visible.
          console.error(`tw-wa-email revert_failed ${JSON.stringify({ bookingUid: uid, attendeeId: b.attendees[0].id, error: revertErr instanceof Error ? revertErr.message : String(revertErr) })}`);
        });
      try {
        const videoUrl = `https://camv.co/rooms/tw-${uid}?hq=true`;
        const { buildCalEventFromBooking } = await import("@calcom/lib/buildCalEventFromBooking");
        const { sendAttendeeInviteEmail } = await import("@calcom/emails/email-manager");
        const evt = await buildCalEventFromBooking({
          booking: { ...b, attendees: [{ ...b.attendees[0], email }, ...b.attendees.slice(1)] } as unknown as Parameters<typeof buildCalEventFromBooking>[0]["booking"],
          organizer: { email: b.user.email, name: b.user.name, timeZone: b.user.timeZone, locale: b.user.locale } as Parameters<typeof buildCalEventFromBooking>[0]["organizer"],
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
      return true;
    },
    rescheduleUrl: (uid) => `${WEBAPP_URL}/reschedule/${uid}`,
    reply: async (to, text) => {
      if (!cfg) return;
      await whatsaffSend(configForOrg(cfg, orgSender), {
        contact_no: to,
        messageType: "text",
        messageText: text,
      });
    },
  });

  return NextResponse.json(outcome);
}

export const POST = defaultResponderForAppDir(withTwPlatformJob("whatsapp-buttons-webhook", postHandler));
