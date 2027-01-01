// t_0d0c93e6: Timeway-side copy of the Whatsaff ledger link wamid -> booking (`tw:<uid>`). Every Timeway message
// we send to an attendee records its wamid on booking.metadata.twWamids (no schema change), so an inbound reply
// whose context.id is one of those wamids is matched to exactly that booking.
const MAX_WAMIDS = 20;

type BookingMetaClient = {
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
};

export const wamidsOf = (metadata: unknown): string[] => {
  const m = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : {};
  return Array.isArray(m.twWamids) ? m.twWamids.filter((x): x is string => typeof x === "string") : [];
};

/**
 * Best effort, never throws: a failed record only means the later free-text reply cannot be matched.
 * One atomic UPDATE that rewrites only metadata.twWamids (jsonb_set), so a concurrent metadata write on the booking
 * (payment, reschedule) is not clobbered by a read-modify-write of the whole object. Returns true when the wamid is
 * on the booking afterwards (appended now or already present).
 */
export async function recordBookingWamid(prisma: BookingMetaClient, uid: string, wamid: string | undefined | null): Promise<boolean> {
  if (!wamid || wamid.length > 256) return false;
  try {
    await prisma.$executeRaw`
      UPDATE "Booking"
      SET "metadata" = jsonb_set(
        CASE WHEN jsonb_typeof("metadata") = 'object' THEN "metadata" ELSE '{}'::jsonb END,
        '{twWamids}',
        (SELECT COALESCE(jsonb_agg(s.x ORDER BY s.o), '[]'::jsonb) FROM (
          SELECT t.x, t.o FROM jsonb_array_elements(
            (CASE WHEN jsonb_typeof("metadata"->'twWamids') = 'array' THEN "metadata"->'twWamids' ELSE '[]'::jsonb END) || jsonb_build_array(${wamid}::text)
          ) WITH ORDINALITY AS t(x, o) ORDER BY t.o DESC LIMIT ${MAX_WAMIDS}
        ) s),
        true)
      WHERE "uid" = ${uid}
        AND NOT (CASE WHEN jsonb_typeof("metadata"->'twWamids') = 'array' THEN "metadata"->'twWamids' ELSE '[]'::jsonb END) @> jsonb_build_array(${wamid}::text)`;
    return true;
  } catch {
    return false;
  }
}
