import { type PlanView, planLabel } from "@lib/tw-billing/entitlement";
import { ManagePlanButton } from "./billing-actions";
import { ChangePlan } from "./change-plan";

type T = (key: string, options?: Record<string, unknown>) => string;

/** Owners/admins get the portal button; members get the plan line and nothing else. */
export default function BillingPlan({
  role,
  plan,
  trialEndsAt,
  checkoutReturned = false,
  t,
}: {
  role: "admin" | "member";
  plan: PlanView;
  /** ISO date of the onboarding Pro trial recorded on the user (t_35c16210); no charge is implied. */
  trialEndsAt?: string | null;
  checkoutReturned?: boolean;
  /** Request-locale translator (J2): the strings are Arabic when the app locale is Arabic. */
  t: T;
}) {
  if (plan.state === "unreachable") {
    return (
      <p role="alert" data-testid="billing-error">
        {t("tw_billing_error")}
      </p>
    );
  }
  const label = planLabel(plan.planCode);
  const plain = { interpolation: { escapeValue: false } };
  const line = label
    ? t("tw_current_plan", {
        plan: t(`tw_plan_${plan.planCode?.toLowerCase()}`, { defaultValue: label }),
        ...plain,
      })
    : t("tw_no_active_plan");
  const status = t(`tw_status_${plan.status.toLowerCase()}`, { defaultValue: plan.status });
  const trial = trialEndsAt ? (
    <p data-testid="billing-trial">{t("tw_pro_trial_until", { date: trialEndsAt.slice(0, 10), ...plain })}</p>
  ) : null;
  if (role === "member") return <p data-testid="billing-plan-line">{line}</p>;
  return (
    <section data-testid="billing-admin">
      <p data-testid="billing-plan-line">{line}</p>
      <p data-testid="billing-status">{t("tw_billing_status", { status, ...plain })}</p>
      {trial}
      {checkoutReturned && <p data-testid="billing-checkout-return">{t("tw_checkout_return")}</p>}
      <ChangePlan
        currentPlan={plan.planCode}
        hasPaidSubscription={
          !!plan.planCode &&
          plan.planCode.toLowerCase() !== "free" &&
          ["ACTIVE", "TRIALING", "PAST_DUE"].includes(plan.status.toUpperCase())
        }
        labels={{
          title: t("tw_change_plan"),
          plan: t("tw_change_plan_plan"),
          interval: t("tw_change_plan_interval"),
          month: t("tw_interval_month"),
          year: t("tw_interval_year"),
          free: t("tw_plan_free"),
          pro: t("tw_plan_pro"),
          team: t("tw_plan_teams"),
          review: t("tw_change_plan_review"),
          confirmTitle: t("tw_change_plan_confirm_title"),
          confirmFree: t("tw_change_plan_confirm_free"),
          confirmPaid: t("tw_change_plan_confirm_paid"),
          confirm: t("tw_change_plan_confirm"),
          back: t("tw_change_plan_back"),
          error: t("tw_billing_action_error"),
        }}
      />
      <ManagePlanButton labels={{ manage: t("tw_manage_plan"), error: t("tw_billing_action_error") }} />
    </section>
  );
}
