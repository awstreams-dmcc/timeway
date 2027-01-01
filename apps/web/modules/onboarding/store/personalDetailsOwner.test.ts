import { describe, expect, it } from "vitest";
import type { PersonalDetails } from "./onboarding-store";
import { ownPersonalDetails } from "./personalDetailsOwner";

const base: PersonalDetails = { name: "MD Test", username: "mdt", timezone: "UTC", bio: "hi", avatar: "x" };

describe("ownPersonalDetails", () => {
  it("drops details typed by another account (the 'MD Test' prefill)", () => {
    expect(ownPersonalDetails({ ...base, ownerEmail: "md@example.com" }, "new@example.com").name).toBe("");
  });
  it("drops legacy details with no owner", () => {
    const out = ownPersonalDetails(base, "new@example.com");
    expect(out.name).toBe("");
    expect(out.avatar).toBeNull();
  });
  it("keeps the same account's draft, case-insensitively", () => {
    expect(ownPersonalDetails({ ...base, ownerEmail: "New@Example.com" }, "new@example.com").name).toBe(
      "MD Test"
    );
  });
});
