import { type PlanView, planLabel } from "@lib/tw-billing/entitlement";

/** Read-only: no price, no checkout, no portal link. Members get the same line, nothing else. */
export default function BillingPlan({
  role,
  plan,
  trialEndsAt,
}: {
  role: "admin" | "member";
  plan: PlanView;
  /** ISO date of the onboarding Pro trial recorded on the user (t_35c16210); no charge is implied. */
  trialEndsAt?: string | null;
}) {
  if (plan.state === "unreachable") {
    return (
      <p role="alert" data-testid="billing-error">
        We could not load your plan from Passport. Try again in a few minutes.
      </p>
    );
  }
  const label = planLabel(plan.planCode);
  const line = label ? `Current plan: ${label}` : "No active plan";
  const trial = trialEndsAt ? (
    <p data-testid="billing-trial">Pro trial until {trialEndsAt.slice(0, 10)}</p>
  ) : null;
  if (role === "member") return <p data-testid="billing-plan-line">{line}</p>;
  return (
    <section data-testid="billing-admin">
      <p data-testid="billing-plan-line">{line}</p>
      <p data-testid="billing-status">Status: {plan.status}</p>
      {trial}
    </section>
  );
}
