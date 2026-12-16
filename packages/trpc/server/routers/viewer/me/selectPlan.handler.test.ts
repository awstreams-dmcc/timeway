import { describe, expect, it } from "vitest";
import { applyPlanChoice } from "./selectPlan.handler";

const now = new Date("2026-12-16T00:00:00.000Z");

describe("applyPlanChoice", () => {
  it("free records only the choice", () => {
    expect(applyPlanChoice(null, "free", now)).toEqual({ selectedPlan: "free" });
  });
  it("team records only the choice and keeps other metadata", () => {
    expect(applyPlanChoice({ isPremium: true }, "team", now)).toEqual({ isPremium: true, selectedPlan: "team" });
  });
  it("pro records a 14-day trial", () => {
    const m = applyPlanChoice({}, "pro", now);
    expect(m.selectedPlan).toBe("pro");
    expect(m.planTrialStartedAt).toBe("2026-12-16T00:00:00.000Z");
    expect(m.planTrialEndsAt).toBe("2026-12-30T00:00:00.000Z");
  });
  it("re-selecting pro does not extend the trial", () => {
    const first = applyPlanChoice({}, "pro", now);
    const again = applyPlanChoice(first, "pro", new Date("2027-01-10T00:00:00.000Z"));
    expect(again.planTrialEndsAt).toBe("2026-12-30T00:00:00.000Z");
  });
  it("Pro -> Free clears the trial dates and keeps other metadata", () => {
    const pro = applyPlanChoice({ isPremium: true }, "pro", now);
    const free = applyPlanChoice(pro, "free", now);
    expect(free).toEqual({ isPremium: true, selectedPlan: "free" });
    expect("planTrialEndsAt" in free).toBe(false);
    expect("planTrialStartedAt" in free).toBe(false);
  });
  it("Pro -> Team keeps the trial record", () => {
    const pro = applyPlanChoice({}, "pro", now);
    expect(applyPlanChoice(pro, "team", now).planTrialEndsAt).toBe("2026-12-30T00:00:00.000Z");
  });
});
