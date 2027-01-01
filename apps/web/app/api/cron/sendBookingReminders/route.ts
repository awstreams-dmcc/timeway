import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import dayjs from "@calcom/dayjs";
import {
  AttendeeBookingReminderEmail,
  HostBookingReminderEmail,
  type ReminderWindow,
} from "@calcom/emails/templates/booking-reminder-email";
import { getCalEventResponses } from "@calcom/features/bookings/lib/getCalEventResponses";
import { fetchHasCard, makeGate } from "@calcom/features/tw-whatsapp/enforcement";
import { isWindowAllowedByOptIn } from "@calcom/features/tw-whatsapp/reminderOptIn";
import { runWhatsappReminders } from "@calcom/features/tw-whatsapp/reminders";
import { getTranslation } from "@calcom/i18n/server";
import { withTwPlatformJob } from "@calcom/lib/server/tw-org-scope/unattended";
import prisma from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { fetchPlan, passportConfigFromEnv } from "@lib/tw-billing/entitlement";
import { BookingStatus, ReminderType } from "@calcom/prisma/enums";
import type { CalendarEvent, Person } from "@calcom/types/Calendar";
import { isCronAuthorized } from "@calcom/lib/server/cronAuth";
import { buildHeartbeat, countDueBookings } from "./heartbeat";
import { pingReminderMonitor } from "./monitorPing";

// TW-WF-1: 24 h and 1 h reminders to the attendee and every host. Run every 5 minutes.
const WINDOWS: ReminderWindow[] = [1440, 60];

async function toPerson(p: { name: string | null; email: string; timeZone: string; locale?: string | null }): Promise<Person> {
  const locale = p.locale ?? "en";
  return {
    name: p.name ?? "",
    email: p.email,
    timeZone: p.timeZone,
    language: { translate: await getTranslation(locale, "common"), locale },
  };
}

async function postHandler(request: NextRequest) {
  if (!isCronAuthorized(request, { allowBearerSecret: false })) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const now = dayjs();
  const sent: Record<string, number> = {};
  const failures: string[] = [];
  const candidateCount: Record<number, number> = {};
  const dueCount: Record<number, number | null> = {};

  for (const windowMin of WINDOWS) {
    const bookings = await prisma.booking.findMany({
      where: {
        status: BookingStatus.ACCEPTED,
        startTime: { gt: now.toDate(), lte: now.add(windowMin, "minute").toDate() },
      },
      select: {
        id: true,
        uid: true,
        iCalUID: true,
        title: true,
        description: true,
        startTime: true,
        endTime: true,
        createdAt: true,
        location: true,
        responses: true,
        customInputs: true,
        userPrimaryEmail: true,
        user: { select: { id: true, name: true, email: true, timeZone: true, locale: true, username: true } },
        attendees: { select: { name: true, email: true, timeZone: true, locale: true } },
        references: { select: { type: true, meetingUrl: true } },
        eventType: {
          select: {
            id: true,
            slug: true,
            bookingFields: true,
            metadata: true,
            hosts: {
              select: { user: { select: { id: true, name: true, email: true, timeZone: true, locale: true } } },
            },
          },
        },
      },
    });

    candidateCount[windowMin] = bookings.length;
    // Observability must never block sending: a failed count means due is unknown (null), not a failed run.
    try {
      dueCount[windowMin] = await countDueBookings(prisma, now.toDate(), windowMin, BookingStatus.ACCEPTED);
    } catch (err) {
      dueCount[windowMin] = null;
      console.error("sendBookingReminders heartbeat count failed", windowMin, err);
    }

    const done = await prisma.reminderMail.findMany({
      where: {
        reminderType: ReminderType.BOOKING_REMINDER,
        elapsedMinutes: windowMin,
        referenceId: { in: bookings.map((b) => b.id) },
      },
      select: { referenceId: true },
    });
    const doneIds = new Set(done.map((d) => d.referenceId));

    for (const booking of bookings) {
      if (doneIds.has(booking.id) || !booking.user) continue;
      // R-181: the 1 h reminder is opt-in per event type (default off); confirmation and 24 h are unchanged.
      if (!isWindowAllowedByOptIn(windowMin, booking.eventType?.metadata)) continue;
      // A booking made inside the window never gets that window's reminder (it just got the confirmation).
      if (dayjs(booking.createdAt).isAfter(dayjs(booking.startTime).subtract(windowMin, "minute"))) continue;

      try {
        // Claim first so an overlapping run cannot double-send.
        await prisma.reminderMail.create({
          data: { referenceId: booking.id, reminderType: ReminderType.BOOKING_REMINDER, elapsedMinutes: windowMin },
        });

        const organizer = await toPerson(booking.user);
        const attendees = await Promise.all(booking.attendees.map(toPerson));
        const meetingUrl = booking.references.find((r) => r.meetingUrl)?.meetingUrl;
        const evt = {
          type: booking.eventType?.slug ?? booking.title,
          title: booking.title,
          description: booking.description || undefined,
          ...getCalEventResponses({ bookingFields: booking.eventType?.bookingFields ?? null, booking }),
          location: booking.location ?? "",
          ...(meetingUrl ? { videoCallData: { type: "google_meet_video", id: "", password: "", url: meetingUrl } } : {}),
          startTime: booking.startTime.toISOString(),
          endTime: booking.endTime.toISOString(),
          bookerUrl: "https://timeway.co",
          organizer: { ...organizer, id: booking.user.id, email: booking.userPrimaryEmail ?? booking.user.email },
          attendees,
          uid: booking.uid,
          iCalUID: booking.iCalUID ?? undefined,
        } as unknown as CalendarEvent;

        const sends: Promise<unknown>[] = [];
        for (const a of attendees) sends.push(new AttendeeBookingReminderEmail(evt, a, windowMin).sendEmail());
        sends.push(new HostBookingReminderEmail({ calEvent: evt, window: windowMin }).sendEmail());
        const seen = new Set([evt.organizer.email.toLowerCase()]);
        for (const h of booking.eventType?.hosts ?? []) {
          if (seen.has(h.user.email.toLowerCase())) continue;
          seen.add(h.user.email.toLowerCase());
          sends.push(
            new HostBookingReminderEmail({
              calEvent: evt,
              teamMember: await toPerson(h.user),
              window: windowMin,
            }).sendEmail()
          );
        }
        await Promise.all(sends);
        sent[String(windowMin)] = (sent[String(windowMin)] ?? 0) + 1;
      } catch (e) {
        failures.push(`${booking.uid}:${windowMin}`);
        console.error("sendBookingReminders failed", booking.uid, windowMin, e);
      }
    }
  }

  // WC-TW-10a: WhatsApp leg; a no-op until the WHATSAFF_* / TW_WA_* env is set.
  // WA-METER-c: allowance / 3x cap / card-on-file gate in front of each WhatsApp send.
  const passport = passportConfigFromEnv();
  const gate = makeGate(
    {
      used: (orgId, period) =>
        withTwOrg(prisma, orgId, async (tx) => {
          const a = await tx.whatsappDelivery.aggregate({ where: { orgId, period }, _sum: { units: true } });
          return a._sum.units ?? 0;
        }),
      externalRef: (orgId) =>
        withTwOrg(prisma, orgId, async (tx) => {
          const o = await tx.organization.findUnique({ where: { id: orgId }, select: { externalRef: true } });
          return o?.externalRef ?? null;
        }),
      planCode: async (ref) => {
        const p = await fetchPlan(ref, passport);
        return p.state === "ok" ? p.planCode : null;
      },
      hasCard: (ref) => fetchHasCard(passport, ref),
      isTrialing: async (ref) => {
        const p = await fetchPlan(ref, passport);
        return p.state === "ok" && p.status.toUpperCase() === "TRIALING";
      },
      usedSince: (orgId, since) =>
        withTwOrg(prisma, orgId, async (tx) => {
          const a = await tx.whatsappDelivery.aggregate({ where: { orgId, deliveredAt: { gte: since } }, _sum: { units: true } });
          return a._sum.units ?? 0;
        }),
    },
    {
      // Zero-unit marker rows in tw_whatsapp_delivery (unique message id): durable record, never counted against the allowance.
      mark: (orgId, messageId, channel, period, at) =>
        withTwOrg(prisma, orgId, async (tx) => {
          const r = await tx.whatsappDelivery.createMany({
            data: [{ orgId, messageId, channel, units: 0, period, deliveredAt: at }],
            skipDuplicates: true,
          });
          return r.count === 1;
        }),
    }
  );
  const whatsapp = await runWhatsappReminders(now.toDate(), gate).catch((e: unknown) => {
    console.error("whatsapp reminders failed", e instanceof Error ? e.message : "error");
    return { sent: 0, skipped: 0, failures: ["whatsapp:run"], emailFallback: 0, capBlocked: 0 };
  });

  // TW-REMINDER-HEARTBEAT: one structured line per run; a silent zero fails the run so the Coolify task shows failed.
  const heartbeat = buildHeartbeat(
    {
      candidates1440: candidateCount[1440] ?? 0,
      candidates60: candidateCount[60] ?? 0,
      due1440: dueCount[1440] ?? null,
      due60: dueCount[60] ?? null,
    },
    sent
  );
  if (heartbeat.silentZero) {
    console.error("sendBookingReminders heartbeat", JSON.stringify(heartbeat));
    await pingReminderMonitor("fail", JSON.stringify(heartbeat));
    return NextResponse.json({ sent, failures, whatsapp, heartbeat, error: "silent_zero_candidates" }, { status: 500 });
  }
  console.info("sendBookingReminders heartbeat", JSON.stringify(heartbeat));
  await pingReminderMonitor("ok", JSON.stringify(heartbeat));

  return NextResponse.json({ sent, failures, whatsapp });
}

// TW-T9.2b3: cross-org job. Without a platform scope forced RLS on Booking returns zero rows (no session on a cron call).
export const POST = defaultResponderForAppDir(withTwPlatformJob("sendBookingReminders", postHandler));
