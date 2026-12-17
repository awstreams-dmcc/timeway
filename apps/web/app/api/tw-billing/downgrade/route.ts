import { runBillingRoute } from "@lib/tw-billing/billingRoute";

export const dynamic = "force-dynamic";

/** Pro->Free: cancels the org's Passport/Stripe subscription (t_5684a208). Owner/admin of the session org only. */
export async function POST() {
  return runBillingRoute({ kind: "cancel" });
}
