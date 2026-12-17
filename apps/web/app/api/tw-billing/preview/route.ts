import { runBillingRoute } from "@lib/tw-billing/billingRoute";
import { parseCheckoutBody } from "@lib/tw-billing/passportBilling";

export const dynamic = "force-dynamic";

/** Review step: plan, interval, price, charged today and next renewal, all computed by Passport (BILLING-2). */
export async function POST(req: Request) {
  const body = parseCheckoutBody(await req.json().catch(() => null));
  return runBillingRoute(body ? { kind: "preview", ...body } : null);
}
