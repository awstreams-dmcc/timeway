/** @vitest-environment jsdom */
import { computeSeatUsage } from "@calcom/features/tw-members/seats";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../packages/i18n/locales/ar/common.json";
import en from "../../../../../packages/i18n/locales/en/common.json";
import { fetchCurrentSubscription, pendingFromPreview } from "../../../lib/tw-billing/passportBilling";
import BillingPlan from "./billing-plan";
import { routeFor } from "./change-plan";

const tFor =
  (dict: Record<string, string>) =>
  (key: string, o: Record<string, unknown> = {}) =>
    (dict[key] ?? (o.defaultValue as string) ?? key).replace(/\{\{(\w+)\}\}/g, (_, k) => String(o[k]));
const t = tFor(en as unknown as Record<string, string>);
const tAr = tFor(ar as unknown as Record<string, string>);

describe("BillingPlan", () => {
  it("admin sees plan and status", () => {
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Pro");
    expect(screen.getByTestId("billing-admin")).toBeTruthy();
    expect(screen.getByTestId("billing-manage")).toBeTruthy();
  });
  it("member sees only the plan line, no controls", () => {
    const { container } = render(
      <BillingPlan role="member" plan={{ state: "ok", planCode: "free", status: "ACTIVE" }} t={t} />
    );
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Free");
    expect(container.querySelector("button, a, input")).toBeNull();
    expect(screen.queryByTestId("billing-admin")).toBeNull();
  });
  it("unreachable shows an error, not a plan", () => {
    render(<BillingPlan role="admin" plan={{ state: "unreachable" }} t={t} />);
    expect(screen.getByTestId("billing-error")).toBeTruthy();
    expect(screen.queryByTestId("billing-plan-line")).toBeNull();
  });
  it("unknownOrg renders the Free plan with Free · n used and the upgrade control (t_f24df6c5)", () => {
    render(
      <BillingPlan role="admin" plan={{ state: "unknownOrg" }} seats={computeSeatUsage("free", 2)} t={t} />
    );
    expect(screen.queryByTestId("billing-error")).toBeNull();
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Free");
    expect(screen.getByTestId("billing-seats").textContent).toBe(`${en.tw_seats_label}Free · 2 used`);
    expect(screen.getByTestId("change-plan")).toBeTruthy();
    expect((screen.getByTestId("change-plan-target") as HTMLSelectElement).textContent).toContain("Pro");
    expect(screen.queryByTestId("billing-manage")).toBeNull();
  });
  it("no subscription (ok, no plan, NONE) renders Free with Upgrade and no portal button (t_5d71e52b)", () => {
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: null, status: "NONE" }} t={t} />);
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Free");
    expect(screen.queryByText(en.tw_no_active_plan)).toBeNull();
    expect(screen.getByTestId("change-plan")).toBeTruthy();
    expect(screen.queryByTestId("billing-manage")).toBeNull();
  });
  it("Pro trial keeps the Manage button", () => {
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "TRIALING" }} t={t} />);
    expect(screen.getByTestId("billing-manage")).toBeTruthy();
  });
  it("shows the recorded Pro trial end to an admin", () => {
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: null, status: "NONE" }}
        trialEndsAt="2026-12-30T00:00:00.000Z"
        t={t}
      />
    );
    expect(screen.getByTestId("billing-trial").textContent).toBe(`${en.tw_billing_trial_ends}2026-12-30`);
  });
  it("checkout return shows the plan re-read from Passport, with a reload hint", () => {
    render(
      <BillingPlan
        role="admin"
        checkoutReturned
        plan={{ state: "ok", planCode: "teams", status: "ACTIVE" }}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Team");
    expect(screen.getByTestId("billing-checkout-return").textContent).toBe(en.tw_checkout_return);
  });
  it("manage button only for admins", () => {
    render(<BillingPlan role="member" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    expect(screen.queryByTestId("billing-manage")).toBeNull();
  });
  it("renders the plan screen in Arabic with no English words", () => {
    const { container } = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "free", status: "ACTIVE" }}
        trialEndsAt="2026-12-30T00:00:00.000Z"
        t={tAr}
      />
    );
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("الخطة الحالية: مجاني");
    expect(screen.getByTestId("billing-status").textContent).toBe("الحالةنشطة");
    expect(container.textContent).not.toMatch(/Current plan|Status|trial/);
  });
});

describe("ChangePlan (t_fd4be854)", () => {
  const adminPaid = (
    <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />
  );
  it("review step must precede any request, and Free is offered only from a paid plan", () => {
    render(adminPaid);
    const sel = screen.getByTestId("change-plan-target") as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(["pro", "team", "free"]);
    expect(screen.queryByTestId("change-plan-confirm")).toBeNull();
  });
  it("Free shows the confirmation text and no interval", () => {
    render(adminPaid);
    fireEvent.change(screen.getByTestId("change-plan-target"), { target: { value: "free" } });
    expect(screen.queryByTestId("change-plan-interval")).toBeNull();
    fireEvent.click(screen.getByTestId("change-plan-review"));
    expect(screen.getByTestId("change-plan-summary").textContent).toMatch(/Switch to Free/);
    fireEvent.click(screen.getByTestId("change-plan-confirm-back"));
    expect(screen.queryByTestId("change-plan-confirm")).toBeNull();
  });
  it("routes: free -> downgrade, paid with sub -> change-plan, paid without -> checkout", () => {
    expect(routeFor("free", true)).toBe("/api/tw-billing/downgrade");
    expect(routeFor("team", true)).toBe("/api/tw-billing/change-plan");
    expect(routeFor("pro", false)).toBe("/api/tw-billing/checkout");
  });
  it("a Free org cannot pick Free", () => {
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "free", status: "ACTIVE" }} t={t} />);
    const sel = screen.getByTestId("change-plan-target") as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(["pro", "team"]);
  });
  it("members get no change-plan control", () => {
    render(<BillingPlan role="member" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    expect(screen.queryByTestId("change-plan")).toBeNull();
  });
});

describe("billing screen (BILLING-2)", () => {
  afterEach(() => vi.restoreAllMocks());
  const sub = {
    interval: "year" as const,
    priceCents: 99000,
    currency: "aed",
    nextRenewalAt: 1800000000,
    trialEnd: null,
  };
  it("plan card shows interval, price, renewal and the tax note", () => {
    render(
      <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} sub={sub} t={t} />
    );
    expect(screen.getByTestId("billing-interval").textContent).toContain(en.tw_interval_year);
    expect(screen.getByTestId("billing-price").textContent).toContain("990.00");
    expect(screen.getByTestId("billing-renewal").textContent).toContain("2027");
    expect(screen.getByText(en.tw_billing_tax_note)).toBeTruthy();
  });
  it("a scheduled downgrade shows the end date", () => {
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        sub={sub}
        endsAt={1800000000}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-downgrade-notice").textContent).toContain("2027");
    expect(screen.queryByTestId("billing-renewal")).toBeNull();
  });
  it("shows a scheduled interval switch and a pending cancellation", () => {
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        sub={{
          ...sub,
          pendingInterval: { interval: "year", effectiveAt: 1800000000 },
          cancelsAt: 1800000000,
        }}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-pending-interval").textContent).toContain("2027");
    expect(screen.getByTestId("billing-pending-cancel").textContent).toContain("2027");
  });
  it("renders both rows from a Passport preview fixture (fields as Passport#195 returns them)", async () => {
    const fixture = {
      direction: "none",
      intervalSwitch: false,
      fromPlanCode: "pro",
      toPlanCode: "pro",
      fromInterval: "month",
      toInterval: "month",
      effectiveAt: 1790000000,
      amountDueNow: 0,
      currency: "aed",
      endsTrial: false,
      seats: null,
      priceCents: 9900,
      nextRenewalAt: 1800000000,
      trialEnd: null,
      pendingChange: { toPlanCode: "pro", toInterval: "year", effectiveAt: 1800000000 },
      cancelAtPeriodEnd: true,
      periodEnd: 1800000000,
    };
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    const live = await fetchCurrentSubscription("ref", "pro", {
      baseUrl: "https://passport.test",
      serviceKey: "svc",
      fetchImpl: fetchImpl as never,
    });
    expect(live?.pendingInterval).toEqual({ interval: "year", effectiveAt: 1800000000 });
    expect(live?.cancelsAt).toBe(1800000000);
    render(
      <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} sub={live} t={t} />
    );
    console.log("PLANCARD pending-interval:", screen.getByTestId("billing-pending-interval").textContent);
    console.log("PLANCARD pending-cancel:", screen.getByTestId("billing-pending-cancel").textContent);
    expect(screen.getByTestId("billing-pending-interval")).toBeTruthy();
    expect(screen.getByTestId("billing-pending-cancel")).toBeTruthy();
  });
  it("TW-BILLING-CANCEL-AT: portal cancel_at on a trial maps to cancelsAt and shows the no-charge notice", () => {
    expect(pendingFromPreview({ cancelAtPeriodEnd: false, cancelAt: 1799752848, periodEnd: 1 }).cancelsAt).toBe(1799752848);
    expect(pendingFromPreview({ cancelAtPeriodEnd: true, periodEnd: 7 }).cancelsAt).toBe(7);
    expect(pendingFromPreview({ cancelAtPeriodEnd: false, periodEnd: 7 }).cancelsAt).toBeNull();
    render(
      <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "TRIALING" }} sub={{ ...sub, cancelsAt: 1799752848 }} t={t} />
    );
    expect(screen.getByTestId("billing-pending-cancel")).toBeTruthy();
    expect(screen.getByTestId("billing-trial-cancel-notice")).toBeTruthy();
    expect(screen.queryByTestId("billing-renewal")).toBeNull();
  });
  it("TRIALING + cancelsAt: the Change-plan card says the trial ends without charge on that date; other states unchanged", () => {
    const base = { state: "ok" as const, planCode: "pro", status: "TRIALING" };
    const { unmount } = render(
      <BillingPlan role="admin" plan={base} sub={{ ...sub, cancelsAt: 1799752848 }} t={t} />
    );
    const card = screen.getByTestId("change-plan");
    const note = card.querySelector('[data-testid="change-plan-trial-cancel-notice"]');
    expect(note?.textContent).toMatch(/will not be charged/);
    expect(note?.textContent).toContain("January 12, 2027");
    unmount();
    render(<BillingPlan role="admin" plan={base} sub={{ ...sub, cancelsAt: null }} t={t} />);
    expect(screen.queryByTestId("change-plan-trial-cancel-notice")).toBeNull();
    unmount();
    render(
      <BillingPlan role="admin" plan={{ ...base, status: "ACTIVE" }} sub={{ ...sub, cancelsAt: 1799752848 }} t={t} />
    );
    expect(screen.queryByTestId("change-plan-trial-cancel-notice")).toBeNull();
  });
  it("shows neither row when nothing is pending", () => {
    render(
      <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} sub={sub} t={t} />
    );
    expect(screen.queryByTestId("billing-pending-interval")).toBeNull();
    expect(screen.queryByTestId("billing-pending-cancel")).toBeNull();
  });
  it("renders Arabic dates and amounts with Arabic labels", () => {
    const { container } = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        sub={sub}
        locale="ar"
        t={tAr}
      />
    );
    expect(screen.getByTestId("billing-price").textContent).toContain(ar.tw_per_year);
    expect(container.textContent).not.toMatch(/Price|Next renewal|per year/);
  });
  it("Arabic plan card renders inside an RTL container with the manage button in the card", () => {
    const { container } = render(
      <div dir="rtl">
        <BillingPlan
          role="admin"
          plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
          sub={sub}
          locale="ar"
          t={tAr}
        />
      </div>
    );
    const card = screen.getByTestId("billing-plan-card");
    expect(container.firstElementChild?.getAttribute("dir")).toBe("rtl");
    expect(card.textContent).toContain(ar.tw_billing_plan_card);
    expect(card.textContent).toContain(ar.tw_billing_tax_note);
    expect(card.contains(screen.getByTestId("billing-manage"))).toBe(true);
    // logical layout only: no physical left/right utilities that would not mirror
    expect(card.outerHTML).not.toMatch(/class="[^"]*\b(ml|mr|pl|pr|text-left|text-right)-?/);
  });
  it("review step shows Passport's numbers before any change is sent", async () => {
    const f = vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify({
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
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", f);
    render(
      <BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} sub={sub} t={t} />
    );
    fireEvent.change(screen.getByTestId("change-plan-target"), { target: { value: "team" } });
    fireEvent.change(screen.getByTestId("change-plan-interval"), { target: { value: "year" } });
    fireEvent.click(screen.getByTestId("change-plan-review"));
    await waitFor(() => expect(screen.getByTestId("review-today")).toBeTruthy());
    expect(screen.getByTestId("review-today").textContent).toContain("412.50");
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]?.[0])).toBe("/api/tw-billing/preview");
    vi.unstubAllGlobals();
  });
  it("a failed portal open shows the machine code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "x", code: "INTERNAL_ERROR" }), { status: 502 }))
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    fireEvent.click(screen.getByTestId("billing-manage"));
    await waitFor(() =>
      expect(screen.getByTestId("billing-action-error").textContent).toContain("INTERNAL_ERROR")
    );
    vi.unstubAllGlobals();
  });
  it("a portal failure with no machine code never prints (code: none)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("oops", { status: 500 }))
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    fireEvent.click(screen.getByTestId("billing-manage"));
    await waitFor(() => expect(screen.getByTestId("billing-action-error")).toBeTruthy());
    expect(screen.getByTestId("billing-action-error").textContent).not.toContain("none");
    vi.unstubAllGlobals();
  });
  it("meter reads x of 300 used (Pro) with SMS coming, EN and AR", () => {
    const meter = { period: "2026-12", used: 120, allowance: 300 };
    const { unmount } = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        meter={meter}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-meter-wa").textContent).toContain("120 of 300 used");
    expect(screen.getByTestId("billing-meter-sms").textContent).toContain("SMS coming");
    unmount();
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        meter={meter}
        t={tAr}
      />
    );
    expect(screen.getByTestId("billing-meter-sms").textContent).toContain(ar.tw_meter_sms_coming);
  });
  it("Team meter shows 1,500; no meter and no member view render nothing", () => {
    const { unmount } = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "team", status: "ACTIVE" }}
        meter={{ period: "2026-12", used: 0, allowance: 1500 }}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-meter-wa").textContent).toContain("0 of 1,500 used");
    unmount();
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "free", status: "ACTIVE" }} t={t} />);
    expect(screen.queryByTestId("billing-meter-card")).toBeNull();
  });
});

describe("invoice list", () => {
  const invoices = [
    {
      id: "in_1",
      number: "ABC-0001",
      status: "paid",
      amountPaid: 1900,
      amountDue: 0,
      currency: "usd",
      created: 1797000000,
      hostedInvoiceUrl: "https://invoice.stripe.com/i/x",
      invoicePdf: null,
    },
  ];
  const plan = { state: "ok" as const, planCode: "pro", status: "ACTIVE" };
  it("lists amount, date and a link for each invoice", () => {
    render(<BillingPlan role="admin" plan={plan} invoices={invoices} t={t} />);
    const row = screen.getByTestId("billing-invoice-row");
    expect(row.textContent).toContain("$19.00");
    expect(row.textContent).toContain("ABC-0001");
    expect(row.textContent).toContain("2026");
    expect(screen.getByTestId("billing-invoice-link").getAttribute("href")).toBe(
      "https://invoice.stripe.com/i/x"
    );
  });
  it("renders no invoice card when there are none, and none for members", () => {
    const { unmount } = render(<BillingPlan role="admin" plan={plan} invoices={[]} t={t} />);
    expect(screen.queryByTestId("billing-invoices")).toBeNull();
    unmount();
    render(<BillingPlan role="member" plan={plan} invoices={invoices} t={t} />);
    expect(screen.queryByTestId("billing-invoices")).toBeNull();
  });
  it("renders in Arabic", () => {
    render(<BillingPlan role="admin" plan={plan} invoices={invoices} locale="ar" t={tAr} />);
    expect(screen.getByTestId("billing-invoices").textContent).toContain("الفواتير");
  });
  it("J9: shows the seat line on billing (3 included, 5 used, 2 extra x $8) and none when unmetered", () => {
    const seats = computeSeatUsage("pro", 5);
    const { unmount } = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        seats={seats}
        t={t}
      />
    );
    expect(screen.getByTestId("billing-seats")).toBeTruthy();
    expect(screen.getByTestId("billing-seats").textContent).toContain("3 included");
    expect(screen.getByTestId("billing-seats").textContent).toContain("2 extra × $8");
    unmount();
    const ar = render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }}
        seats={seats}
        t={tAr}
      />
    );
    expect(screen.getByTestId("billing-seats").textContent).toContain("3 مضمّنة");
    ar.unmount();
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} t={t} />);
    expect(screen.queryByTestId("billing-seats")).toBeNull();
  });
});
