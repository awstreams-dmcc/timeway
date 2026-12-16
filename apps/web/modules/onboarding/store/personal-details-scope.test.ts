import { describe, expect, it } from "vitest";
import { EMPTY_PERSONAL_DETAILS, personalDetailsFor } from "./personal-details-scope";

const draft = { ...EMPTY_PERSONAL_DETAILS, name: "AWstreams QA", ownerEmail: "qa@awstreams.com" };

describe("personalDetailsFor", () => {
  it("ignores another person's draft", () => {
    expect(personalDetailsFor(draft, "invitee@example.com").name).toBe("");
  });
  it("ignores a legacy draft with no owner", () => {
    expect(personalDetailsFor({ ...draft, ownerEmail: undefined }, "invitee@example.com").name).toBe("");
  });
  it("keeps the signed-in user's own draft (case-insensitive)", () => {
    expect(personalDetailsFor(draft, "QA@Awstreams.com").name).toBe("AWstreams QA");
  });
  it("is empty without an email or draft", () => {
    expect(personalDetailsFor(draft, "").name).toBe("");
    expect(personalDetailsFor(undefined, "a@b.c").name).toBe("");
  });
});
