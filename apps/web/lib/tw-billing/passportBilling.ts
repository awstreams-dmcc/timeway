/**
 * Checkout and customer-portal sessions for /upgrade and /settings/billing (t_0cb590a9, CO.3).
 * Both are brokered by Passport's billing.controller (POST /billing/checkout-session, /billing/portal-session,
 * guarded by the TIMEWAY service key). Timeway holds no Stripe key and never names a Price id or an amount:
 * Passport resolves the Price from planCode + interval, and decides TEST or LIVE mode with its own keys.
 * Plan changes reach Timeway only through Passport's Stripe webhook -> ProductSubscription -> entitlement snapshot.
 */

import type { PassportConfig } from "./entitlement";
import { failureFromError, failureFromResponse, logPassportFailure, type PassportLog } from "./passportLog";

/** Shown to the client for any upstream failure; the real status and code go to the log only. */
export const BILLING_ERROR = "Billing is temporarily unavailable. Please try again in a few minutes.";

export const CHECKOUT_PLANS = ["pro", "team"] as const;
export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number];
export type Interval = "month" | "year";

export type BillingAction =
  | { kind: "checkout"; planCode: CheckoutPlan; interval: Interval }
  | { kind: "portal" };

export type BillingResult =
  | { status: 200; url: string }
  | { status: 400 | 401 | 403 | 404 | 502; error: string };

export type BillingActionDeps = {
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
  /** Public https origin of this app, from server config, never from the request. */
  appUrl: string;
  /** Receives the single failure line per failed Passport call; defaults to console.error. */
  log?: PassportLog;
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
  cfg: PassportConfig,
  log?: PassportLog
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
      const errBody = await res.json().catch(() => null);
      logPassportFailure(path, failureFromResponse(res.status, errBody), log);
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (err) {
    logPassportFailure(path, failureFromError(err), log);
    return null;
  }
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
  if (!ref || !deps.passport) return { status: 502, error: BILLING_ERROR };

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
      deps.passport,
      deps.log
    );
    const url = out?.checkoutUrl;
    return typeof url === "string" ? { status: 200, url } : { status: 502, error: BILLING_ERROR };
  }
  out = await postPassport(
    "/billing/portal-session",
    { organizationId: ref, returnUrl: back.toString() },
    deps.passport,
    deps.log
  );
  const url = out?.portalUrl;
  return typeof url === "string" ? { status: 200, url } : { status: 502, error: BILLING_ERROR };
}
