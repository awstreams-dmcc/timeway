import { type PlanView, planLabel } from "@lib/tw-billing/entitlement";
import { ManagePlanButton } from "./billing-actions";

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
      {checkoutReturned && (
        <p data-testid="billing-checkout-return">
          {t("tw_checkout_return")}
        </p>
      )}
      <ManagePlanButton labels={{ manage: t("tw_manage_plan"), error: t("tw_billing_action_error") }} />
    </section>
  );
}
