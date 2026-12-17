import { runBillingRoute } from "@lib/tw-billing/billingRoute";
import { parseCheckoutBody } from "@lib/tw-billing/passportBilling";

export const dynamic = "force-dynamic";

/** Upgrade or interval switch for an org that already has a Passport subscription (t_fd4be854). */
export async function POST(req: Request) {
  const body = parseCheckoutBody(await req.json().catch(() => null));
  return runBillingRoute(body ? { kind: "change", ...body } : null);
}
