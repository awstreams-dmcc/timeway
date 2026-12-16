/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import BillingPlan from "./billing-plan";

describe("BillingPlan", () => {
  it("admin sees plan and status", () => {
    render(<BillingPlan role="admin" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} />);
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Pro");
    expect(screen.getByTestId("billing-admin")).toBeTruthy();
    expect(screen.getByTestId("billing-manage")).toBeTruthy();
  });
  it("member sees only the plan line, no controls", () => {
    const { container } = render(
      <BillingPlan role="member" plan={{ state: "ok", planCode: "free", status: "ACTIVE" }} />
    );
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Free");
    expect(container.querySelector("button, a, input")).toBeNull();
    expect(screen.queryByTestId("billing-admin")).toBeNull();
  });
  it("unreachable shows an error, not a plan", () => {
    render(<BillingPlan role="admin" plan={{ state: "unreachable" }} />);
    expect(screen.getByTestId("billing-error")).toBeTruthy();
    expect(screen.queryByTestId("billing-plan-line")).toBeNull();
  });
  it("shows the recorded Pro trial end to an admin", () => {
    render(
      <BillingPlan
        role="admin"
        plan={{ state: "ok", planCode: null, status: "NONE" }}
        trialEndsAt="2026-12-30T00:00:00.000Z"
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
      />
    );
    expect(screen.getByTestId("billing-plan-line").textContent).toBe("Current plan: Teams");
    expect(screen.getByTestId("billing-checkout-return")).toBeTruthy();
  });
  it("manage button only for admins", () => {
    render(<BillingPlan role="member" plan={{ state: "ok", planCode: "pro", status: "ACTIVE" }} />);
    expect(screen.queryByTestId("billing-manage")).toBeNull();
  });
});
