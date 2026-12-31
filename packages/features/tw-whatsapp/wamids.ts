// t_0d0c93e6: Timeway-side copy of the Whatsaff ledger link wamid -> booking (`tw:<uid>`). Every Timeway message
// we send to an attendee records its wamid on booking.metadata.twWamids (no schema change), so an inbound reply
// whose context.id is one of those wamids is matched to exactly that booking.
const MAX_WAMIDS = 20;

type BookingMetaClient = {
  booking: {
    findUnique(args: { where: { uid: string }; select: { metadata: true } }): Promise<{ metadata: unknown } | null>;
    update(args: { where: { uid: string }; data: { metadata: Record<string, unknown> } }): Promise<unknown>;
  };
};

export const wamidsOf = (metadata: unknown): string[] => {
  const m = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : {};
  return Array.isArray(m.twWamids) ? m.twWamids.filter((x): x is string => typeof x === "string") : [];
};

/** Best effort, never throws: a failed record only means the later free-text reply cannot be matched. */
export async function recordBookingWamid(prisma: BookingMetaClient, uid: string, wamid: string | undefined | null): Promise<boolean> {
  if (!wamid || wamid.length > 256) return false;
  try {
    const b = await prisma.booking.findUnique({ where: { uid }, select: { metadata: true } });
    if (!b) return false;
    const meta = b.metadata && typeof b.metadata === "object" && !Array.isArray(b.metadata) ? (b.metadata as Record<string, unknown>) : {};
    const cur = wamidsOf(meta);
    if (cur.includes(wamid)) return true;
    await prisma.booking.update({ where: { uid }, data: { metadata: { ...meta, twWamids: [...cur, wamid].slice(-MAX_WAMIDS) } } });
    return true;
  } catch {
    return false;
  }
}
