/**
 * Checkout and customer-portal sessions for /upgrade and /settings/billing (t_0cb590a9, CO.3).
 * Both are brokered by Passport's billing.controller (POST /billing/checkout-session, /billing/portal-session,
 * guarded by the TIMEWAY service key). Timeway holds no Stripe key and never names a Price id or an amount:
 * Passport resolves the Price from planCode + interval, and decides TEST or LIVE mode with its own keys.
 * Plan changes reach Timeway only through Passport's Stripe webhook -> ProductSubscription -> entitlement snapshot.
 */

import type { PassportConfig } from "./entitlement";

export const CHECKOUT_PLANS = ["pro", "team"] as const;
export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number];
export type Interval = "month" | "year";

export type BillingAction =
  | { kind: "checkout"; planCode: CheckoutPlan; interval: Interval }
  | { kind: "portal" }
  | { kind: "cancel" }
  | { kind: "change"; planCode: CheckoutPlan; interval: Interval };

export type BillingResult =
  | { status: 200; url: string }
  | { status: 400 | 401 | 403 | 404 | 502; error: string };

export type BillingActionDeps = {
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
  /** Public https origin of this app, from server config, never from the request. */
  appUrl: string;
};

export function parseCheckoutBody(raw: unknown): { planCode: CheckoutPlan; interval: Interval } | null {
  if (!raw || typeof raw !== "object") return null;
  const { planCode, interval } = raw as { planCode?: unknown; interval?: unknown };
  if (!CHECKOUT_PLANS.includes(planCode as CheckoutPlan)) return null;
  if (interval !== "month" && interval !== "year") return null;
  return { planCode: planCode as CheckoutPlan, interval };
}

async function postPassport(
  path: string,
  body: unknown,
  cfg: PassportConfig
): Promise<Record<string, unknown> | null> {
  const f = cfg.fetchImpl ?? fetch;
  try {
    const res = await f(new URL(path, cfg.baseUrl), {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.serviceKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
      cache: "no-store",
    });
    if (!res.ok) {
      logPassportFailure(path, res.status, await readErrorCode(res));
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (err) {
    logPassportFailure(path, "exception", err instanceof Error ? err.name : "UnknownError");
    return null;
  }
}

/** Only the machine code from the error body is kept, and only if it looks like one: never body text. */
async function readErrorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { code?: unknown } | null)?.code;
    return typeof code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : "none";
  } catch {
    return "none";
  }
}

// Passport's 4xx/5xx used to vanish into a bare 502 (J8); one line, no body, keys or email.
function logPassportFailure(path: string, status: number | "exception", code: string): void {
  console.error(`[tw-billing] passport call failed path=${path} status=${status} code=${code}`);
}

/**
 * Pro->Free (t_5684a208): Passport is the plan of record, so choosing Free cancels the org's Passport/Stripe
 * subscription (trial included). Timeway never writes the plan itself; Passport's webhook sets free + no trial.
 * Returns false (and logs one line) when Passport refuses; the caller keeps the user's Free choice either way.
 */
export async function cancelPassportSubscription(
  orgRef: string,
  cfg: PassportConfig | null
): Promise<boolean> {
  if (!cfg) return false;
  const out = await postPassport("/v1/billing/change-plan/cancel", { organizationId: orgRef }, cfg);
  return out !== null;
}

/** Owner/admin of the SESSION org only; the org is never taken from the request. */
export async function startBillingSession(
  userId: number | undefined,
  email: string | null | undefined,
  sessionOrgId: string | null | undefined,
  action: BillingAction,
  deps: BillingActionDeps
): Promise<BillingResult> {
  if (!userId) return { status: 401, error: "login required" };
  if (!sessionOrgId) return { status: 404, error: "no organization" };
  if (!(await deps.listAdminOrgIds(userId)).includes(sessionOrgId))
    return { status: 403, error: "owner or admin only" };
  const ref = await deps.getExternalRef(sessionOrgId);
  if (!ref || !deps.passport) return { status: 502, error: "billing unavailable" };

  const back = new URL("/settings/billing", deps.appUrl);
  let out: Record<string, unknown> | null;
  if (action.kind === "checkout") {
    if (!email) return { status: 400, error: "account has no email" };
    const success = new URL(back);
    success.searchParams.set("checkout", "success");
    const cancel = new URL("/upgrade", deps.appUrl);
    out = await postPassport(
      "/billing/checkout-session",
      {
        organizationId: ref,
        planCode: action.planCode,
        interval: action.interval,
        customerEmail: email,
        successUrl: success.toString(),
        cancelUrl: cancel.toString(),
      },
      deps.passport
    );
    const url = out?.checkoutUrl;
    return typeof url === "string" ? { status: 200, url } : { status: 502, error: "billing unavailable" };
  }
  if (action.kind === "change") {
    // Upgrade / interval switch for an org that already has a Passport subscription (t_fd4be854). Passport prices it
    // (plan + interval, never an amount); the plan flips on its webhook, never here.
    out = await postPassport(
      "/v1/billing/change-plan",
      { organizationId: ref, planCode: action.planCode, interval: action.interval },
      deps.passport
    );
    return out ? { status: 200, url: back.toString() } : { status: 502, error: "billing unavailable" };
  }
  if (action.kind === "cancel") {
    // Pro->Free (t_5684a208): Passport is the plan of record; cancel its subscription (trial included). The plan
    // and trial fields flip on Passport's webhook, never here. No subscription yet is not an error for the user.
    out = await postPassport("/v1/billing/change-plan/cancel", { organizationId: ref }, deps.passport);
    return out ? { status: 200, url: back.toString() } : { status: 502, error: "billing unavailable" };
  }
  out = await postPassport(
    "/billing/portal-session",
    { organizationId: ref, returnUrl: back.toString() },
    deps.passport
  );
  const url = out?.portalUrl;
  return typeof url === "string" ? { status: 200, url } : { status: 502, error: "billing unavailable" };
}
