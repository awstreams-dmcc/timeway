import type { PassportConfig, PlanView } from "./entitlement";
import { fetchPlan } from "./entitlement";
import { type CurrentSubscription, fetchCurrentSubscription } from "./passportBilling";

export type BillingView =
  | { kind: "login" }
  | { kind: "notFound" }
  | {
      kind: "page";
      role: "admin" | "member";
      plan: PlanView;
      orgId: string;
      sub: CurrentSubscription | null;
    };

export type BillingDeps = {
  /** CustomHostnameRepository.listAdminOrgIds: orgs where the user is owner or admin. */
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  /** Membership of the user in the session org, read inside withTwOrg(sessionOrgId). */
  isMemberOfOrg: (userId: number, orgId: string) => Promise<boolean>;
  /** Organization.externalRef (Passport org id) read inside withTwOrg. */
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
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
  return { kind: "page", role: isAdmin ? "admin" : "member", plan, orgId: sessionOrgId, sub };
}
