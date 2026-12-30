import { computeSeatUsage, type SeatUsage } from "@calcom/features/tw-members/seats";
import { allowanceFor, periodOf, type UsageMeter } from "@calcom/features/tw-whatsapp/delivery";
import { TRIAL_WA_CAP, trialWindowStart } from "@calcom/features/tw-whatsapp/enforcement";
import type { PassportConfig, PlanView } from "./entitlement";
import { fetchPlan } from "./entitlement";
import {
  type CurrentSubscription,
  type InvoiceRow,
  fetchCurrentSubscription,
  fetchInvoices,
} from "./passportBilling";

export type BillingView =
  | { kind: "login" }
  | { kind: "notFound" }
  | {
      kind: "page";
      role: "admin" | "member";
      plan: PlanView;
      orgId: string;
      sub: CurrentSubscription | null;
      /** Delivered WhatsApp messages this month against the plan allowance (WA-METER-b); null when the plan has none. */
      meter: UsageMeter | null;
      invoices: InvoiceRow[];
      /** J9: included / used / extra seats from the Passport plan and the accepted-member count; null when not seat-metered. */
      seats: SeatUsage | null;
    };

export type BillingDeps = {
  /** CustomHostnameRepository.listAdminOrgIds: orgs where the user is owner or admin. */
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  /** Membership of the user in the session org, read inside withTwOrg(sessionOrgId). */
  isMemberOfOrg: (userId: number, orgId: string) => Promise<boolean>;
  /** Organization.externalRef (Passport org id) read inside withTwOrg. */
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
  /** Accepted members (OrganizationMember rows) of the org, read inside withTwOrg(orgId). */
  countMembers?: (orgId: string) => Promise<number>;
  /** Units counted for the org in the period, read inside withTwOrg(orgId). */
  getUsedUnits?: (orgId: string, period: string) => Promise<number>;
  /** Units delivered since `since` (trial window), read inside withTwOrg(orgId). */
  getUsedSince?: (orgId: string, since: Date) => Promise<number>;
  now?: () => Date;
};

/**
 * `sessionOrgId` is the signed session's twOrgId (CC-13), never a request value.
 * Role and plan are both resolved for that one org, so a user in several orgs sees
 * the org they are signed into.
 */
export async function loadBillingView(
  userId: number | undefined,
  sessionOrgId: string | null | undefined,
  deps: BillingDeps
): Promise<BillingView> {
  if (!userId) return { kind: "login" };
  if (!sessionOrgId) return { kind: "notFound" };
  const isAdmin = (await deps.listAdminOrgIds(userId)).includes(sessionOrgId);
  if (!isAdmin && !(await deps.isMemberOfOrg(userId, sessionOrgId))) return { kind: "notFound" };
  const ref = await deps.getExternalRef(sessionOrgId);
  const plan: PlanView = ref ? await fetchPlan(ref, deps.passport) : { state: "unreachable" };
  // Admins only: the card's interval, price and renewal. Free or unreachable plans have none.
  const paid = plan.state === "ok" && ["ACTIVE", "TRIALING", "PAST_DUE"].includes(plan.status.toUpperCase());
  const sub =
    isAdmin && ref && paid && plan.state === "ok"
      ? await fetchCurrentSubscription(ref, plan.planCode, deps.passport)
      : null;
  const allowance = plan.state === "ok" ? allowanceFor(plan.planCode) : null;
  const now = (deps.now ?? (() => new Date()))();
  const period = periodOf(now);
  // TW-TRIAL-WA-CAP: while trialing, the meter is the separate trial allowance (30 in the 14-day window); 300 applies from the first charge.
  const trialing = plan.state === "ok" && plan.status.toUpperCase() === "TRIALING";
  const meter: UsageMeter | null =
    trialing && deps.getUsedSince
      ? { period, allowance: TRIAL_WA_CAP, trial: true, used: await deps.getUsedSince(sessionOrgId, trialWindowStart(now)).catch(() => 0) }
      : allowance !== null && deps.getUsedUnits
        ? { period, allowance, used: await deps.getUsedUnits(sessionOrgId, period).catch(() => 0) }
        : null;
  // Admins only, and only once the org has had a paid plan; a failed read shows an empty list, never an error page.
  const invoices = isAdmin && ref && paid ? await fetchInvoices(ref, deps.passport) : [];
  const seats =
    (plan.state === "ok" || plan.state === "unknownOrg") && deps.countMembers
      ? computeSeatUsage(
          plan.state === "ok" ? (plan.planCode ?? "free") : "free",
          await deps.countMembers(sessionOrgId).catch(() => 0)
        )
      : null;
  return {
    kind: "page",
    role: isAdmin ? "admin" : "member",
    plan,
    orgId: sessionOrgId,
    sub,
    invoices,
    meter,
    seats,
  };
}
