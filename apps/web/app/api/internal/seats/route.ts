import { createHash, timingSafeEqual } from "node:crypto";
import process from "node:process";
import { computeSeatUsage, countAcceptedMembers } from "@calcom/features/tw-members/seats";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export const SEATS_SECRET_HEADER = "x-tw-internal-secret";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (v: string) => createHash("sha256").update(v).digest();
const empty = (status: number) =>
  new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

/**
 * J8 seats (a): internal, secret-gated read of one org's seat usage for the seat-sync job (card b).
 * GET ?orgId=<uuid> -> { orgId, plan, allowance, accepted, extraSeats, extraSeatCents, extraMonthlyCents }.
 * Accepted members only. Read-only. 503 when TW_INTERNAL_SEATS_SECRET is unset (fail closed).
 */
export async function GET(req: NextRequest) {
  const expected = process.env.TW_INTERNAL_SEATS_SECRET;
  if (!expected) return empty(503);
  const provided = req.headers.get(SEATS_SECRET_HEADER);
  if (!provided) return empty(401);
  if (!timingSafeEqual(digest(provided), digest(expected))) return empty(403);

  const orgId = req.nextUrl.searchParams.get("orgId");
  if (!orgId || !UUID_RE.test(orgId)) return empty(400);

  const found = await withTwOrg(prisma, orgId, async (tx) => {
    const org = await tx.organization.findUnique({ where: { id: orgId }, select: { planCode: true } });
    return org ? { planCode: org.planCode, accepted: await countAcceptedMembers(tx, orgId) } : null;
  });
  if (!found) return empty(404);

  const usage = computeSeatUsage(found.planCode, found.accepted);
  return NextResponse.json(
    {
      orgId,
      metered: usage !== null,
      plan: usage?.plan ?? null,
      allowance: usage?.allowance ?? null,
      accepted: found.accepted,
      extraSeats: usage?.extraSeats ?? 0,
      extraSeatCents: usage?.extraSeatCents ?? null,
      extraMonthlyCents: usage?.extraMonthlyCents ?? 0,
    },
    { headers: { "cache-control": "no-store" } }
  );
}
