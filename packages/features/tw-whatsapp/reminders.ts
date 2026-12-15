import dayjs from "@calcom/dayjs";
import prisma from "@calcom/prisma";
import { Prisma } from "@calcom/prisma/client";
import { BookingStatus, ReminderType } from "@calcom/prisma/enums";

import { reminderWindowsFromEnv, sendWhatsappReminder, whatsaffConfigFromEnv } from "./sender";
import { configForOrg, loadOrgSender, type OrgWaSender } from "./senderResolver";

// WC-TW-10a: WhatsApp leg of the TW-WF-1 reminder cron. Same claim table as the email leg; the WhatsApp
// claim uses elapsedMinutes = -window so the two channels never block each other (no schema change).
export const waClaimMinutes = (windowMin: number) => -windowMin;

export async function runWhatsappReminders(
  now = new Date()
): Promise<{ sent: number; skipped: number; failures: string[] }> {
  const cfg = whatsaffConfigFromEnv();
  const out = { sent: 0, skipped: 0, failures: [] as string[] };
  if (!cfg) return out;
  // WC-TW-10b: one sender lookup per org per run.
  const senders = new Map<string, OrgWaSender | null>();
  const senderFor = async (twOrgId: string | null) => {
    if (!twOrgId) return null;
    if (!senders.has(twOrgId))
      senders.set(
        twOrgId,
        await loadOrgSender(prisma as unknown as Parameters<typeof loadOrgSender>[0], twOrgId)
      );
    return senders.get(twOrgId) ?? null;
  };

  // J6: windows chosen per event type on the settings screen join the env windows; the loop body is unchanged.
  const windows = new Set(reminderWindowsFromEnv());
  try {
    const typed = await prisma.eventType.findMany({
      where: { metadata: { path: ["twWhatsapp"], not: Prisma.JsonNull } },
      select: { metadata: true },
    });
    for (const t of typed) {
      const w = (t.metadata as { twWhatsapp?: { enabled?: unknown; reminderWindows?: unknown } } | null)?.twWhatsapp;
      if (w?.enabled === false || !Array.isArray(w?.reminderWindows)) continue;
      for (const m of w.reminderWindows) if (Number.isInteger(m) && m > 0) windows.add(m as number);
    }
  } catch (e) {
    console.error("whatsapp reminder windows lookup failed", e instanceof Error ? e.message : "error");
  }

  for (const windowMin of Array.from(windows).sort((a, b) => b - a)) {
    const bookings = await prisma.booking.findMany({
      where: {
        status: BookingStatus.ACCEPTED,
        startTime: { gt: now, lte: dayjs(now).add(windowMin, "minute").toDate() },
      },
      select: {
        id: true,
        uid: true,
        twOrgId: true,
        title: true,
        startTime: true,
        createdAt: true,
        eventType: { select: { metadata: true } },
        responses: true,
        attendees: {
          select: { name: true, phoneNumber: true, locale: true, timeZone: true },
          orderBy: { id: "asc" },
          take: 1,
        },
      },
    });
    if (bookings.length === 0) continue;

    const done = await prisma.reminderMail.findMany({
      where: {
        reminderType: ReminderType.BOOKING_REMINDER,
        elapsedMinutes: waClaimMinutes(windowMin),
        referenceId: { in: bookings.map((b) => b.id) },
      },
      select: { referenceId: true },
    });
    const doneIds = new Set(done.map((d) => d.referenceId));

    for (const b of bookings) {
      if (doneIds.has(b.id)) continue;
      // J6: the per-event-type screen writes metadata.twWhatsapp; honour on/off and the chosen windows.
      // No stored setting = the env windows apply as before. This only filters; the send path is unchanged.
      const wa = (b.eventType?.metadata as { twWhatsapp?: { enabled?: unknown; reminderWindows?: unknown } } | null)
        ?.twWhatsapp;
      if (wa?.enabled === false) continue;
      if (Array.isArray(wa?.reminderWindows) && !wa.reminderWindows.includes(windowMin)) continue;
      if (dayjs(b.createdAt).isAfter(dayjs(b.startTime).subtract(windowMin, "minute"))) continue;
      const a = b.attendees[0];
      if (!a) continue;
      const responses = (b.responses ?? {}) as Record<string, unknown>;
      const phone =
        a.phoneNumber ??
        (typeof responses.attendeePhoneNumber === "string" ? responses.attendeePhoneNumber : null);
      try {
        await prisma.reminderMail.create({
          data: {
            referenceId: b.id,
            reminderType: ReminderType.BOOKING_REMINDER,
            elapsedMinutes: waClaimMinutes(windowMin),
          },
        });
        const r = await sendWhatsappReminder(
          {
            uid: b.uid,
            title: b.title,
            startTime: b.startTime,
            attendee: { name: a.name, phone, locale: a.locale, timeZone: a.timeZone },
          },
          configForOrg(cfg, await senderFor(b.twOrgId))
        );
        if (r === "sent") out.sent++;
        else if (r === "skipped") out.skipped++;
        else out.failures.push(`${b.uid}:wa:${windowMin}`);
      } catch (e) {
        out.failures.push(`${b.uid}:wa:${windowMin}`);
        console.error("whatsapp reminder failed", b.uid, windowMin, e instanceof Error ? e.message : "error");
      }
    }
  }
  return out;
}
