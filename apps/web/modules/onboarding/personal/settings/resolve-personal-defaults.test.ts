import { describe, expect, it } from "vitest";

import { useOnboardingStore } from "../../store/onboarding-store";
import { resolvePersonalDefaults } from "./resolve-personal-defaults";

describe("onboarding personal details defaults (TW-ONB)", () => {
  it("clean account gets an empty name field", () => {
    expect(resolvePersonalDefaults({ name: "", bio: "" }, null, 7, "")).toEqual({ name: "", bio: "" });
  });

  it("another account's leftover draft ('MD Test') is not prefilled", () => {
    expect(resolvePersonalDefaults({ name: "MD Test", bio: "x" }, 1, 7, "")).toEqual({ name: "", bio: "" });
  });

  it("unowned legacy draft (persisted before owner tracking) is not prefilled", () => {
    expect(resolvePersonalDefaults({ name: "MD Test", bio: "" }, null, 7, "")).toEqual({ name: "", bio: "" });
  });

  it("the same user keeps their own draft; session name is the fallback", () => {
    expect(resolvePersonalDefaults({ name: "Sara", bio: "b" }, 7, 7, "Sam")).toEqual({ name: "Sara", bio: "b" });
    expect(resolvePersonalDefaults({ name: "", bio: "" }, 7, 7, "Sam")).toEqual({ name: "Sam", bio: "" });
  });

  it("claimPersonalDetails wipes a foreign draft and stamps the owner", () => {
    useOnboardingStore.setState({
      personalDetails: { name: "MD Test", username: "md", timezone: "", bio: "", avatar: null },
      personalDetailsOwnerId: 1,
    });
    useOnboardingStore.getState().claimPersonalDetails(7);
    expect(useOnboardingStore.getState().personalDetails.name).toBe("");
    expect(useOnboardingStore.getState().personalDetailsOwnerId).toBe(7);
    useOnboardingStore.getState().setPersonalDetails({ name: "Sam" });
    useOnboardingStore.getState().claimPersonalDetails(7);
    expect(useOnboardingStore.getState().personalDetails.name).toBe("Sam");
  });
});
