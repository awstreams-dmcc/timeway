import type { PassportConfig, PlanView } from "./entitlement";
import { fetchPlan } from "./entitlement";

export type BillingView =
  | { kind: "login" }
  | { kind: "notFound" }
  | { kind: "page"; role: "admin" | "member"; plan: PlanView; orgId: string };

export type BillingDeps = {
  /** CustomHostnameRepository.listAdminOrgIds: orgs where the user is owner or admin. */
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  /** Any org the user belongs to (first), for members. */
  findMemberOrgId: (userId: number) => Promise<string | null>;
  /** Organization.externalRef (Passport org id) read inside withTwOrg. */
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
};

export async function loadBillingView(userId: number | undefined, deps: BillingDeps): Promise<BillingView> {
  if (!userId) return { kind: "login" };
  const [adminOrg] = await deps.listAdminOrgIds(userId);
  const orgId = adminOrg ?? (await deps.findMemberOrgId(userId));
  if (!orgId) return { kind: "notFound" };
  const ref = await deps.getExternalRef(orgId);
  const plan: PlanView = ref ? await fetchPlan(ref, deps.passport) : { state: "unreachable" };
  return { kind: "page", role: adminOrg ? "admin" : "member", plan, orgId };
}
