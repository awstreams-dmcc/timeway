/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { type BillingActionDeps, fetchInvoices, parseCheckoutBody, pendingFromPreview, startBillingSession } from "./passportBilling";

const ORG = "22222222-2222-4222-8222-222222222222";
const REF = "11111111-1111-4111-8111-111111111111";

function deps(reply: unknown, over: Partial<BillingActionDeps> = {}) {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify(reply), { status: 200 }));
  const d: BillingActionDeps = {
    listAdminOrgIds: async () => [ORG],
    getExternalRef: async () => REF,
    passport: { baseUrl: "https://passport.test", serviceKey: "svc", fetchImpl: fetchImpl as never },
    appUrl: "https://app.timeway.test",
    ...over,
  };
  return { d, fetchImpl };
}
const call = (f: ReturnType<typeof vi.fn>) => {
  const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
  return {
    path: url.pathname,
    body: JSON.parse(String(init.body)),
    headers: init.headers as Record<string, string>,
  };
};

describe("checkout", () => {
  it("posts plan + interval (no price or amount) and returns to /settings/billing", async () => {
    const { d, fetchImpl } = deps({ checkoutUrl: "https://checkout.stripe.com/c/x" });
    const r = await startBillingSession(
      7,
      "a@b.co",
      ORG,
      { kind: "checkout", planCode: "pro", interval: "month" },
      d
    );
    expect(r).toEqual({ status: 200, url: "https://checkout.stripe.com/c/x" });
    const c = call(fetchImpl);
    expect(c.path).toBe("/billing/checkout-session");
    expect(c.headers.authorization).toBe("Bearer svc");
    expect(c.body).toEqual({
      organizationId: REF,
      planCode: "pro",
      interval: "month",
      customerEmail: "a@b.co",
      successUrl: "https://app.timeway.test/settings/billing?checkout=success",
      cancelUrl: "https://app.timeway.test/upgrade",
    });
    expect(JSON.stringify(c.body)).not.toMatch(/price|amount/i);
  });
  it("forwards ownerPhone only when E.164, omits otherwise", async () => {
    const a = { kind: "checkout", planCode: "pro", interval: "month" } as const;
    const ok = deps({ checkoutUrl: "https://c.test/x" }, { getOwnerPhone: async () => "+966512345678" });
    await startBillingSession(7, "a@b.co", ORG, a, ok.d);
    expect(call(ok.fetchImpl).body.ownerPhone).toBe("+966512345678");
    for (const bad of ["0512345678", "+0123456789", "+12345", "+1234567890123456", "+96651 2345678", "", null]) {
      const t = deps({ checkoutUrl: "https://c.test/x" }, { getOwnerPhone: async () => bad });
      await startBillingSession(7, "a@b.co", ORG, a, t.d);
      expect("ownerPhone" in call(t.fetchImpl).body).toBe(false);
    }
  });
  it("rejects unauthenticated, member, and unreachable Passport", async () => {
    const a = { kind: "checkout", planCode: "pro", interval: "month" } as const;
    expect((await startBillingSession(undefined, "a@b.co", ORG, a, deps({}).d)).status).toBe(401);
    expect(
      (await startBillingSession(7, "a@b.co", ORG, a, deps({}, { listAdminOrgIds: async () => [] }).d)).status
    ).toBe(403);
    const down = deps(
      {},
      {
        passport: {
          baseUrl: "https://p.test",
          serviceKey: "k",
          fetchImpl: (async () => {
            throw new Error("x");
          }) as never,
        },
      }
    );
    expect((await startBillingSession(7, "a@b.co", ORG, a, down.d)).status).toBe(502);
    expect((await startBillingSession(7, "a@b.co", ORG, a, deps({}, { passport: null }).d)).status).toBe(502);
  });
  it("parses only known plans and intervals", () => {
    expect(parseCheckoutBody({ planCode: "team", interval: "year" })).toEqual({
      planCode: "team",
      interval: "year",
    });
    expect(parseCheckoutBody({ planCode: "free", interval: "year" })).toBeNull();
    expect(parseCheckoutBody({ planCode: "pro", interval: "week" })).toBeNull();
    expect(parseCheckoutBody({ planCode: "pro", interval: "month", priceId: "price_x" })).not.toBeNull();
    expect(parseCheckoutBody(null)).toBeNull();
  });
});

describe("portal", () => {
  it("returns the portal url with return to /settings/billing", async () => {
    const { d, fetchImpl } = deps({ portalUrl: "https://billing.stripe.com/p/s" });
    expect(await startBillingSession(7, null, ORG, { kind: "portal" }, d)).toEqual({
      status: 200,
      url: "https://billing.stripe.com/p/s",
    });
    const c = call(fetchImpl);
    expect(c.path).toBe("/billing/portal-session");
    expect(c.body).toEqual({ organizationId: REF, returnUrl: "https://app.timeway.test/settings/billing" });
  });
  it("members are refused", async () => {
    const r = await startBillingSession(
      7,
      null,
      ORG,
      { kind: "portal" },
      deps({}, { listAdminOrgIds: async () => [] }).d
    );
    expect(r.status).toBe(403);
  });
});

describe("Pro->Free cancel (t_5684a208)", () => {
  it("posts the org to Passport's cancel endpoint and returns the billing page", async () => {
    const { d, fetchImpl } = deps({ canceled: true });
    const r = await startBillingSession(7, null, ORG, { kind: "cancel" }, d);
    expect(r).toEqual({
      status: 200,
      url: "https://app.timeway.test/settings/billing",
      periodEnd: null,
      canceledNow: true,
    });
    const c = call(fetchImpl);
    expect(c.path).toBe("/v1/billing/change-plan/cancel");
    expect(c.body).toEqual({ organizationId: REF });
  });
  it("an org with no subscription: Passport's 200 no-op is a 200 here, not a 502 (t_c2a5137f item 6)", async () => {
    const { d } = deps({ canceled: false, subscriptionId: null, cancelAtPeriodEnd: false, periodEnd: null });
    expect(await startBillingSession(7, null, ORG, { kind: "cancel" }, d)).toEqual({
      status: 200,
      url: "https://app.timeway.test/settings/billing",
      periodEnd: null,
      canceledNow: false,
    });
  });
  it("members are refused and Passport is never called", async () => {
    const { d, fetchImpl } = deps({}, { listAdminOrgIds: async () => [] });
    expect((await startBillingSession(7, null, ORG, { kind: "cancel" }, d)).status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("change plan (t_fd4be854)", () => {
  it("posts plan + interval to Passport's change-plan and returns the billing page", async () => {
    const { d, fetchImpl } = deps({ subscriptionId: "sub_x" });
    const r = await startBillingSession(
      7,
      null,
      ORG,
      { kind: "change", planCode: "team", interval: "year" },
      d
    );
    expect(r).toEqual({ status: 200, url: "https://app.timeway.test/settings/billing" });
    const c = call(fetchImpl);
    expect(c.path).toBe("/v1/billing/change-plan");
    expect(c.body).toEqual({ organizationId: REF, planCode: "team", interval: "year" });
  });
  it("members are refused and Passport is never called", async () => {
    const { d, fetchImpl } = deps({}, { listAdminOrgIds: async () => [] });
    const a = { kind: "change", planCode: "pro", interval: "month" } as const;
    expect((await startBillingSession(7, null, ORG, a, d)).status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("502 when Passport refuses", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 400 }));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { d } = deps(
      {},
      { passport: { baseUrl: "https://p.test", serviceKey: "k", fetchImpl: f as never } }
    );
    const r = await startBillingSession(
      7,
      null,
      ORG,
      { kind: "change", planCode: "pro", interval: "year" },
      d
    );
    spy.mockRestore();
    expect(r.status).toBe(502);
  });
});

describe("passport failure logging", () => {
  const fail = (fetchImpl: unknown) =>
    deps(
      {},
      { passport: { baseUrl: "https://passport.test", serviceKey: "svc", fetchImpl: fetchImpl as never } }
    ).d;

  it("logs one line with path, status and code for a 500, and still returns 502", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: "INTERNAL_ERROR", message: "secret sk_live_x a@b.co" }), {
          status: 500,
        })
    );
    const r = await startBillingSession(7, "a@b.co", ORG, { kind: "portal" }, fail(f));
    expect(r).toEqual({ status: 502, error: "billing unavailable", code: "INTERNAL_ERROR" });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toBe(
      "[tw-billing] passport call failed path=/billing/portal-session status=500 code=INTERNAL_ERROR"
    );
    expect(line).not.toMatch(/sk_live|a@b\.co|svc/);
    spy.mockRestore();
  });
  it("logs the exception name for a timeout on checkout", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = vi.fn(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    const r = await startBillingSession(
      7,
      "a@b.co",
      ORG,
      { kind: "checkout", planCode: "pro", interval: "month" },
      fail(f)
    );
    expect(r.status).toBe(502);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toBe(
      "[tw-billing] passport call failed path=/billing/checkout-session status=exception code=TimeoutError"
    );
    spy.mockRestore();
  });
  it("logs code=none for a non-JSON error body and nothing on success", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = vi.fn(async () => new Response("<html>oops</html>", { status: 502 }));
    await startBillingSession(7, null, ORG, { kind: "portal" }, fail(f));
    expect(String(spy.mock.calls[0]?.[0])).toContain("status=502 code=none");
    spy.mockClear();
    await startBillingSession(7, null, ORG, { kind: "portal" }, deps({ portalUrl: "https://x" }).d);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("preview + cancel dates + portal code (BILLING-2)", () => {
  const PV = {
    direction: "upgrade",
    fromPlanCode: "pro",
    fromInterval: "month",
    toPlanCode: "team",
    toInterval: "year",
    priceCents: 99000,
    amountDueNow: 41250,
    currency: "aed",
    nextRenewalAt: 1800000000,
    trialEnd: null,
    endsTrial: false,
  };
  it("preview posts plan+interval and maps Passport's numbers untouched", async () => {
    const { d, fetchImpl } = deps(PV);
    const r = await startBillingSession(
      7,
      null,
      ORG,
      { kind: "preview", planCode: "team", interval: "year" },
      d
    );
    expect(call(fetchImpl).path).toBe("/v1/billing/change-plan/preview");
    expect(call(fetchImpl).body).toEqual({ organizationId: REF, planCode: "team", interval: "year" });
    expect(r).toEqual({
      status: 200,
      preview: {
        direction: "upgrade",
        planCode: "team",
        interval: "year",
        priceCents: 99000,
        amountDueNow: 41250,
        currency: "aed",
        nextRenewalAt: 1800000000,
        trialEnd: null,
        endsTrial: false,
      },
    });
  });
  it("preview is admin-only and a malformed answer is a 502", async () => {
    const m = deps(PV, { listAdminOrgIds: async () => [] });
    expect(
      (await startBillingSession(7, null, ORG, { kind: "preview", planCode: "pro", interval: "month" }, m.d))
        .status
    ).toBe(403);
    expect(m.fetchImpl).not.toHaveBeenCalled();
    const bad = deps({ toInterval: "week" });
    expect(
      (
        await startBillingSession(
          7,
          null,
          ORG,
          { kind: "preview", planCode: "pro", interval: "month" },
          bad.d
        )
      ).status
    ).toBe(502);
  });
  it("a scheduled cancel returns the period end and puts it on the success url", async () => {
    const { d } = deps({ canceled: false, cancelAtPeriodEnd: true, periodEnd: 1800000000 });
    const r = await startBillingSession(7, null, ORG, { kind: "cancel" }, d);
    expect(r).toMatchObject({ status: 200, periodEnd: 1800000000, canceledNow: false });
    expect((r as { url: string }).url).toContain("endsAt=1800000000");
  });
});

describe("fetchInvoices (Passport GET /v1/billing/invoices)", () => {
  const inv = {
    id: "in_1",
    number: "ABC-0001",
    status: "paid",
    amountPaid: 1900,
    amountDue: 0,
    currency: "usd",
    created: 1797000000,
    periodStart: 1797000000,
    periodEnd: 1799600000,
    hostedInvoiceUrl: "https://invoice.stripe.com/i/x",
    invoicePdf: "https://pay.stripe.com/invoice/x/pdf",
  };
  const cfgFor = (res: Response | Error) => {
    const fetchImpl = vi.fn(async () => {
      if (res instanceof Error) throw res;
      return res;
    });
    return { fetchImpl, cfg: { baseUrl: "https://passport.test", serviceKey: "svc", fetchImpl: fetchImpl as never } };
  };
  it("GETs with the org ref and service key and maps the whitelisted fields", async () => {
    const { fetchImpl, cfg } = cfgFor(new Response(JSON.stringify({ invoices: [inv] }), { status: 200 }));
    const rows = await fetchInvoices(REF, cfg);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/v1/billing/invoices");
    expect(url.searchParams.get("organizationId")).toBe(REF);
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer svc");
    expect(rows).toEqual([
      {
        id: "in_1",
        number: "ABC-0001",
        status: "paid",
        amountPaid: 1900,
        amountDue: 0,
        currency: "usd",
        created: 1797000000,
        hostedInvoiceUrl: "https://invoice.stripe.com/i/x",
        invoicePdf: "https://pay.stripe.com/invoice/x/pdf",
      },
    ]);
  });
  it("drops non-https links and malformed rows", async () => {
    const { cfg } = cfgFor(
      new Response(
        JSON.stringify({ invoices: [{ ...inv, hostedInvoiceUrl: "javascript:alert(1)", invoicePdf: "http://x" }, { id: 5 }] }),
        { status: 200 }
      )
    );
    const rows = await fetchInvoices(REF, cfg);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hostedInvoiceUrl: null, invoicePdf: null });
  });
  it("returns [] on a Passport error, a network error and no config", async () => {
    expect(await fetchInvoices(REF, cfgFor(new Response("{}", { status: 404 })).cfg)).toEqual([]);
    expect(await fetchInvoices(REF, cfgFor(new Error("boom")).cfg)).toEqual([]);
    expect(await fetchInvoices(REF, null)).toEqual([]);
  });
});

describe("pendingFromPreview cancelsAt (t_ddb0a4e9)", () => {
  it("uses cancelAt when cancel_at_period_end is false (portal cancel on a trial)", () => {
    expect(pendingFromPreview({ cancelAtPeriodEnd: false, cancelAt: 1799752848, periodEnd: 1800000000 }).cancelsAt).toBe(1799752848);
  });
  it("falls back to periodEnd for cancelAtPeriodEnd, null when nothing is scheduled", () => {
    expect(pendingFromPreview({ cancelAtPeriodEnd: true, periodEnd: 1800000000 }).cancelsAt).toBe(1800000000);
    expect(pendingFromPreview({ cancelAtPeriodEnd: false, cancelAt: null, periodEnd: 1800000000 }).cancelsAt).toBeNull();
  });
});
