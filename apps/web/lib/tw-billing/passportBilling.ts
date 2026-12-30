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
  | { kind: "change"; planCode: CheckoutPlan; interval: Interval }
  | { kind: "preview"; planCode: CheckoutPlan; interval: Interval };

/** Review-step numbers from Passport's /v1/billing/change-plan/preview (BILLING-1). Money is minor units, tax inclusive. */
export type PlanPreview = {
  direction: string;
  planCode: string;
  interval: Interval;
  priceCents: number | null;
  amountDueNow: number;
  currency: string;
  /** Unix seconds of the next renewal charge (the trial end while a trial is kept). */
  nextRenewalAt: number | null;
  trialEnd: number | null;
  endsTrial: boolean;
};

export type BillingResult =
  | { status: 200; url: string; periodEnd?: number | null; canceledNow?: boolean }
  | { status: 200; preview: PlanPreview }
  | { status: 400 | 401 | 403 | 404 | 502; error: string; code?: string };

export type BillingActionDeps = {
  listAdminOrgIds: (userId: number) => Promise<string[]>;
  getExternalRef: (orgId: string) => Promise<string | null>;
  passport: PassportConfig | null;
  /** TW-TRIAL-WA-CAP: the admin's verified phone (VerifiedNumber, E.164), for Passport's one-trial-per-phone guard. Optional; never blocks checkout. */
  getOwnerPhone?: (userId: number) => Promise<string | null>;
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

type PassportOutcome =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: number | "exception"; code: string };

async function postPassport(
  path: string,
  body: unknown,
  cfg: PassportConfig
): Promise<Record<string, unknown> | null> {
  const out = await postPassportDetailed(path, body, cfg);
  return out.ok ? out.body : null;
}

/** Same call, but keeps the machine code of a failure so the route can surface it (portal 502, BILLING-2). */
async function postPassportDetailed(
  path: string,
  body: unknown,
  cfg: PassportConfig
): Promise<PassportOutcome> {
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
      const code = await readErrorCode(res);
      logPassportFailure(path, res.status, code);
      return { ok: false, status: res.status, code };
    }
    return { ok: true, body: (await res.json()) as Record<string, unknown> };
  } catch (err) {
    const code = err instanceof Error ? err.name : "UnknownError";
    logPassportFailure(path, "exception", code);
    return { ok: false, status: "exception", code };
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

const E164 = /^\+[1-9]\d{6,14}$/;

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
    const rawPhone = await deps.getOwnerPhone?.(userId).catch(() => null);
    // Passport rejects non-E.164 with a 400 (would fail the whole checkout): send only a valid value, else omit.
    const ownerPhone = typeof rawPhone === "string" && E164.test(rawPhone) ? rawPhone : null;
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
        ...(ownerPhone ? { ownerPhone } : {}),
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
  if (action.kind === "preview") {
    const pv = await postPassport(
      "/v1/billing/change-plan/preview",
      { organizationId: ref, planCode: action.planCode, interval: action.interval },
      deps.passport
    );
    const preview = pv ? toPlanPreview(pv) : null;
    return preview ? { status: 200, preview } : { status: 502, error: "billing unavailable" };
  }
  if (action.kind === "cancel") {
    // Pro->Free (t_5684a208, BILLING-1): a trial cancels now; a paid subscription ends at the period end and Passport
    // returns that date. The plan flips on Passport's webhook, never here.
    out = await postPassport("/v1/billing/change-plan/cancel", { organizationId: ref }, deps.passport);
    if (!out) return { status: 502, error: "billing unavailable" };
    const periodEnd = typeof out.periodEnd === "number" ? out.periodEnd : null;
    const success = new URL(back);
    if (periodEnd && out.cancelAtPeriodEnd === true) success.searchParams.set("endsAt", String(periodEnd));
    return { status: 200, url: success.toString(), periodEnd, canceledNow: out.canceled === true };
  }
  const portal = await postPassportDetailed(
    "/billing/portal-session",
    { organizationId: ref, returnUrl: back.toString() },
    deps.passport
  );
  if (portal.ok && typeof portal.body.portalUrl === "string")
    return { status: 200, url: portal.body.portalUrl };
  // The cause was logged by postPassportDetailed; the user gets the machine code so support can find the Passport log line.
  return { status: 502, error: "billing unavailable", code: portal.ok ? "NO_PORTAL_URL" : portal.code };
}

function toPlanPreview(b: Record<string, unknown>): PlanPreview | null {
  const interval = b.toInterval;
  if (interval !== "month" && interval !== "year") return null;
  if (typeof b.toPlanCode !== "string" || typeof b.currency !== "string") return null;
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return {
    direction: typeof b.direction === "string" ? b.direction : "none",
    planCode: b.toPlanCode,
    interval,
    priceCents: num(b.priceCents),
    amountDueNow: num(b.amountDueNow) ?? 0,
    currency: b.currency,
    nextRenewalAt: num(b.nextRenewalAt),
    trialEnd: num(b.trialEnd),
    endsTrial: b.endsTrial === true,
  };
}

/** Timeway plan codes ("teams" in old entitlements) to the Passport code of the same plan. */
export function passportPlanCode(planCode: string | null | undefined): CheckoutPlan | null {
  const c = (planCode ?? "").toLowerCase();
  if (c === "pro") return "pro";
  if (c === "team" || c === "teams") return "team";
  return null;
}

/** What the plan card shows beyond plan and status: interval, price and the next renewal (or period end). */
export type CurrentSubscription = {
  interval: Interval;
  priceCents: number | null;
  currency: string;
  /** Unix seconds: next renewal charge, the trial end while trialing, or the period end. */
  nextRenewalAt: number | null;
  trialEnd: number | null;
  /** A scheduled interval switch (takes effect at renewal), when Passport reports one. */
  pendingInterval?: { interval: Interval; effectiveAt: number } | null;
  /** Unix seconds a pending cancellation ends access, when Passport reports cancelAtPeriodEnd. */
  cancelsAt?: number | null;
};

/** Reads the scheduled-change fields Passport adds to the preview of the current plan (absent = nothing pending). */
export function pendingFromPreview(
  b: Record<string, unknown>
): Pick<CurrentSubscription, "pendingInterval" | "cancelsAt"> {
  const pc = b.pendingChange as Record<string, unknown> | undefined;
  const pendingInterval =
    pc && (pc.toInterval === "month" || pc.toInterval === "year") && typeof pc.effectiveAt === "number"
      ? { interval: pc.toInterval as Interval, effectiveAt: pc.effectiveAt }
      : null;
  // Passport reports the scheduled cancellation as cancelAt (Stripe cancel_at: the portal's "cancel at end of trial"
  // arrives with cancel_at_period_end=false). Older Passport builds only send cancelAtPeriodEnd + periodEnd.
  const cancelsAt =
    typeof b.cancelAt === "number"
      ? (b.cancelAt as number)
      : b.cancelAtPeriodEnd === true && typeof b.periodEnd === "number"
        ? (b.periodEnd as number)
        : null;
  return { pendingInterval, cancelsAt };
}

/**
 * Passport exposes no subscription read for Timeway, so the card is derived from the preview contract: asking for the
 * current plan on Monthly reports `fromInterval`; if that is Yearly, a second ask for Yearly is a no-op change whose
 * price and renewal are the current ones. Returns null (card omits the rows) when Passport cannot answer.
 */
export async function fetchCurrentSubscription(
  orgRef: string,
  planCode: string | null | undefined,
  cfg: PassportConfig | null
): Promise<CurrentSubscription | null> {
  const plan = passportPlanCode(planCode);
  if (!cfg || !plan) return null;
  const ask = async (interval: Interval) =>
    postPassport(
      "/v1/billing/change-plan/preview",
      { organizationId: orgRef, planCode: plan, interval },
      cfg
    );
  let b = await ask("month");
  if (b && b.fromInterval === "year") b = await ask("year");
  if (!b || (b.fromInterval !== "month" && b.fromInterval !== "year") || b.toInterval !== b.fromInterval)
    return null;
  const pv = toPlanPreview(b);
  if (!pv) return null;
  return {
    interval: pv.interval,
    priceCents: pv.priceCents,
    currency: pv.currency,
    nextRenewalAt: pv.nextRenewalAt,
    trialEnd: pv.trialEnd,
    ...pendingFromPreview(b),
  };
}

/** One row of Passport's GET /v1/billing/invoices (t_357b55df). Minor units, tax inclusive; unix seconds. */
export type InvoiceRow = {
  id: string;
  number: string | null;
  status: string | null;
  amountPaid: number;
  amountDue: number;
  currency: string;
  created: number;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
};

const httpsOrNull = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
};

/** Invoice history from Passport (Timeway holds no Stripe key). Returns [] when Passport cannot answer. */
export async function fetchInvoices(
  orgRef: string,
  cfg: PassportConfig | null,
  limit = 12
): Promise<InvoiceRow[]> {
  if (!cfg) return [];
  const f = cfg.fetchImpl ?? fetch;
  try {
    const url = new URL("/v1/billing/invoices", cfg.baseUrl);
    url.searchParams.set("organizationId", orgRef);
    url.searchParams.set("limit", String(limit));
    const res = await f(url, {
      headers: { authorization: `Bearer ${cfg.serviceKey}` },
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
      cache: "no-store",
    });
    if (!res.ok) {
      logPassportFailure("/v1/billing/invoices", res.status, await readErrorCode(res));
      return [];
    }
    const list = ((await res.json()) as { invoices?: unknown }).invoices;
    if (!Array.isArray(list)) return [];
    const rows: InvoiceRow[] = [];
    for (const r of list as Record<string, unknown>[]) {
      if (!r || typeof r.id !== "string" || typeof r.created !== "number" || typeof r.currency !== "string")
        continue;
      rows.push({
        id: r.id,
        number: typeof r.number === "string" ? r.number : null,
        status: typeof r.status === "string" ? r.status : null,
        amountPaid: typeof r.amountPaid === "number" ? r.amountPaid : 0,
        amountDue: typeof r.amountDue === "number" ? r.amountDue : 0,
        currency: r.currency,
        created: r.created,
        hostedInvoiceUrl: httpsOrNull(r.hostedInvoiceUrl),
        invoicePdf: httpsOrNull(r.invoicePdf),
      });
    }
    return rows;
  } catch (err) {
    logPassportFailure("/v1/billing/invoices", "exception", err instanceof Error ? err.name : "UnknownError");
    return [];
  }
}
