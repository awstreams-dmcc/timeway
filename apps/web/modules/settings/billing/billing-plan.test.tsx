/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ar from "../../../../../packages/i18n/locales/ar/common.json";
import en from "../../../../../packages/i18n/locales/en/common.json";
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
  it("shows the recorded Pro trial end to an admin", () => {
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: null, status: "NONE" }}
        trialEndsAt="2026-12-30T00:00:00.000Z"
        t={t}
      />
    );
    expect(screen.getByTestId("billing-trial").textContent).toBe("Pro trial until 2026-12-30");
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
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Teams");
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
    expect(screen.getByTestId("billing-status").textContent).toBe("الحالة: نشطة");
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
