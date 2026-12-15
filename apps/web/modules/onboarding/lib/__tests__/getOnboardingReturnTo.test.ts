import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.timeway.co" }));

import { getOnboardingReturnTo } from "../getOnboardingReturnTo";

describe("getOnboardingReturnTo (J4-1)", () => {
  it("keeps the step the user left from", () => {
    expect(getOnboardingReturnTo("https://app.timeway.co/onboarding/personal/calendar")).toBe(
      "https://app.timeway.co/onboarding/personal/calendar"
    );
    expect(getOnboardingReturnTo("https://app.timeway.co/getting-started/connected-calendar?x=1")).toBe(
      "https://app.timeway.co/getting-started/connected-calendar?x=1"
    );
  });
  it("drops the hash", () => {
    expect(getOnboardingReturnTo("https://app.timeway.co/onboarding/personal/calendar#a")).toBe(
      "https://app.timeway.co/onboarding/personal/calendar"
    );
  });
  it("falls back (undefined) when missing, invalid, off-origin or not onboarding", () => {
    expect(getOnboardingReturnTo(undefined)).toBeUndefined();
    expect(getOnboardingReturnTo("not a url")).toBeUndefined();
    expect(getOnboardingReturnTo("https://evil.example/onboarding/x")).toBeUndefined();
    expect(getOnboardingReturnTo("https://app.timeway.co/settings/my-account")).toBeUndefined();
    expect(getOnboardingReturnTo("https://app.timeway.co/onboardingx")).toBeUndefined();
  });
});
