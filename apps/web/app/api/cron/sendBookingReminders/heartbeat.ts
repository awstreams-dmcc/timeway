// TW-REMINDER-HEARTBEAT (t_7a64cde2): silent-zero guard for sendBookingReminders.
// 2026-11-07 forced RLS on Booking made the cron answer 200 {sent:{}} for 40 days with no candidates.
// The cron now counts, per window, the ACCEPTED bookings that are due through a platform scope opened
// here (so it does not depend on the handler's own wrapper), and fails when the handler saw none of them.
import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";

export type WindowCounts = Record<string, { candidates: number; due: number }>;

export type ReminderHeartbeat = {
  candidates_1440: number;
  candidates_60: number;
  due_1440: number | null;
  due_60: number | null;
  sent: Record<string, number>;
  silentZero: boolean;
};

type CountClient = {
  booking: { count(args: { where: Record<string, unknown> }): PromiseLike<number> };
};

/** Independent platform-scope count of ACCEPTED bookings starting in (now, now + windowMin]. */
export async function countDueBookings(
  client: CountClient,
  now: Date,
  windowMin: number,
  acceptedStatus: unknown
): Promise<number> {
  return runWithTwPlatform("sendBookingReminders", () =>
    client.booking.count({
      where: {
        status: acceptedStatus,
        startTime: { gt: now, lte: new Date(now.getTime() + windowMin * 60_000) },
      },
    })
  );
}

export function buildHeartbeat(
  counts: { candidates1440: number; candidates60: number; due1440: number | null; due60: number | null },
  sent: Record<string, number>
): ReminderHeartbeat {
  return {
    candidates_1440: counts.candidates1440,
    candidates_60: counts.candidates60,
    due_1440: counts.due1440,
    due_60: counts.due60,
    sent,
    // Silent zero: bookings are due in a window, yet the handler's query returned none of them. due null = count failed (unknown): never a failure.
    silentZero: ((counts.due1440 ?? 0) > 0 && counts.candidates1440 === 0) || ((counts.due60 ?? 0) > 0 && counts.candidates60 === 0),
  };
}
