import type { PlanView } from "./entitlement";

/**
 * J9: the plan that sizes the seat line. Passport's live entitlement wins; the local planCode column is
 * only the fallback when the read is missing (no external ref), unreachable, or not "ok".
 */
export function effectivePlanCode(live: PlanView | null, localPlanCode: string | null | undefined): string | null | undefined {
  return live?.state === "ok" && live.planCode ? live.planCode : localPlanCode;
}
