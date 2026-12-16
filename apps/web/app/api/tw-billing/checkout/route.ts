import { runBillingRoute } from "@lib/tw-billing/billingRoute";
import { parseCheckoutBody } from "@lib/tw-billing/passportBilling";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = parseCheckoutBody(await req.json().catch(() => null));
  return runBillingRoute(body ? { kind: "checkout", ...body } : null);
}
