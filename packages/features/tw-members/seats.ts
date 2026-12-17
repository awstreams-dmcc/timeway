/**
 * J8 seats (CM.3 / CM.7): seats included per plan, extra-seat price, and how many ACCEPTED members
 * exceed the allowance. Pure functions, no DB. Only accepted members count: an OrganizationMember row
 * exists only after an invite is accepted, pending invites live in OrganizationInvite and never count.
 * Prices are tax inclusive USD cents from PART CM (CM.3: extra seat $8 Pro, $7 Team per month).
 */

export type SeatPlan = "free" | "pro" | "team";

export const SEATS_INCLUDED: Record<SeatPlan, number> = { free: 1, pro: 3, team: 10 };
/** null = extra seats are not sold on this plan (Free upgrades instead). */
export const EXTRA_SEAT_CENTS: Record<SeatPlan, number | null> = { free: null, pro: 800, team: 700 };

/** Passport planCodes seen in the wild ("teams" is the legacy spelling of Team); anything else is not seat-metered. */
export function seatPlanOf(code: string | null | undefined): SeatPlan | null {
  const c = (code ?? "").trim().toLowerCase();
  if (c === "free" || c === "pro") return c;
  if (c === "team" || c === "teams") return "team";
  return null;
}

export type SeatUsage = {
  plan: SeatPlan;
  allowance: number;
  accepted: number;
  /** Accepted members above the allowance; 0 when within it. */
  extraSeats: number;
  /** Price of one extra seat per month in cents; null when the plan sells none. */
  extraSeatCents: number | null;
  /** extraSeats * extraSeatCents, 0 when the plan sells none. */
  extraMonthlyCents: number;
  /** Plan to suggest when the org is at or over its allowance; null when nothing higher exists. */
  upgradeTo: SeatPlan | null;
};

const NEXT: Record<SeatPlan, SeatPlan | null> = { free: "pro", pro: "team", team: null };

export function computeSeatUsage(planCode: string | null | undefined, accepted: number): SeatUsage | null {
  const plan = seatPlanOf(planCode);
  if (!plan) return null;
  const count = Math.max(0, Math.trunc(accepted));
  const allowance = SEATS_INCLUDED[plan];
  const extraSeats = Math.max(0, count - allowance);
  const extraSeatCents = EXTRA_SEAT_CENTS[plan];
  return {
    plan,
    allowance,
    accepted: count,
    extraSeats,
    extraSeatCents,
    extraMonthlyCents: extraSeatCents === null ? 0 : extraSeats * extraSeatCents,
    upgradeTo: count >= allowance ? NEXT[plan] : null,
  };
}

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Accepted members of an org; call inside withTwOrg(orgId). */
export async function countAcceptedMembers(tx: Any, orgId: string): Promise<number> {
  return tx.organizationMember.count({ where: { orgId } });
}
