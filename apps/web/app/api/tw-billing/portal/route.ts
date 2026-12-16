import { runBillingRoute } from "@lib/tw-billing/billingRoute";

export const dynamic = "force-dynamic";

export async function POST() {
  return runBillingRoute({ kind: "portal" });
}
