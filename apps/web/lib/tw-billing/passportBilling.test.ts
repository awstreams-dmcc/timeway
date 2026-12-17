/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { BILLING_ERROR, type BillingActionDeps, parseCheckoutBody, startBillingSession } from "./passportBilling";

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

describe("Passport failure logging", () => {
  const checkout = { kind: "checkout", planCode: "pro", interval: "month" } as const;

  it("logs exactly one line with Passport's status and error code, no secrets, and returns a clear 502", async () => {
    const log = vi.fn();
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ statusCode: 502, code: "STRIPE_UNAVAILABLE", message: "stripe\ndown" }), {
          status: 502,
        })
    );
    const { d } = deps(null, {
      log,
      passport: { baseUrl: "https://passport.test", serviceKey: "svc-secret", fetchImpl: fetchImpl as never },
    });
    const r = await startBillingSession(7, "a@b.co", ORG, checkout, d);
    expect(r).toEqual({ status: 502, error: BILLING_ERROR });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      '[tw-billing] passport call failed op=/billing/checkout-session status=502 code=STRIPE_UNAVAILABLE message="stripe down"'
    );
    expect(log.mock.calls[0][0]).not.toContain("svc-secret");
  });

  it("logs a network failure as status=none code=network_error (portal)", async () => {
    const log = vi.fn();
    const { d } = deps(null, {
      log,
      passport: {
        baseUrl: "https://passport.test",
        serviceKey: "svc",
        fetchImpl: (async () => {
          throw new TypeError("fetch failed");
        }) as never,
      },
    });
    const r = await startBillingSession(7, "a@b.co", ORG, { kind: "portal" }, d);
    expect(r.status).toBe(502);
    expect(log).toHaveBeenCalledWith(
      '[tw-billing] passport call failed op=/billing/portal-session status=none code=network_error message="fetch failed"'
    );
  });

  it("falls back to code=unknown when the error body is not JSON", async () => {
    const log = vi.fn();
    const { d } = deps(null, {
      log,
      passport: {
        baseUrl: "https://passport.test",
        serviceKey: "svc",
        fetchImpl: (async () => new Response("<html>bad gateway</html>", { status: 502 })) as never,
      },
    });
    await startBillingSession(7, "a@b.co", ORG, checkout, d);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("status=502 code=unknown"));
  });

  it("does not log on success", async () => {
    const log = vi.fn();
    const { d } = deps({ checkoutUrl: "https://checkout.stripe.com/c/x" }, { log });
    await startBillingSession(7, "a@b.co", ORG, checkout, d);
    expect(log).not.toHaveBeenCalled();
  });
});
