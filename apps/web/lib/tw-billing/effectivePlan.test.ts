import { describe, expect, it } from "vitest";
import { effectivePlanCode } from "./effectivePlan";
import type { PlanView } from "./entitlement";

describe("effectivePlanCode (J9: Passport first, local column fallback)", () => {
  it("live Passport plan wins over the local planCode column", () => {
    const live: PlanView = { state: "ok", planCode: "pro", status: "ACTIVE" };
    expect(effectivePlanCode(live, "free")).toBe("pro");
  });
  it("falls back to the local planCode when the read was not attempted (no external ref)", () => {
    expect(effectivePlanCode(null, "free")).toBe("free");
  });
  it("falls back to the local planCode when Passport is unreachable", () => {
    expect(effectivePlanCode({ state: "unreachable" }, "starter")).toBe("starter");
  });
});
