import { describe, expect, it } from "vitest";

import type { TFunction } from "i18next";

import en from "../../i18n/locales/en/common.json";
import AccountVerifyEmail from "./account-verify-email";

class TestAccountVerifyEmail extends AccountVerifyEmail {
  public async getPayload() {
    return await this.getNodeMailerPayload();
  }
}

const t = ((key: string, vars?: Record<string, unknown>) => {
  const template = (en as Record<string, string>)[key] ?? key;
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, name) => String(vars?.[name] ?? ""));
}) as unknown as TFunction;

describe("AccountVerifyEmail footer brand", () => {
  it("signs off as Timeway in both the HTML and plain-text variants", async () => {
    const payload = await new TestAccountVerifyEmail({
      language: t,
      user: { name: "Test", email: "test@example.com" },
      verificationEmailLink: "https://app.timeway.co/verify?token=abc",
    }).getPayload();

    expect(String(payload.html)).toContain("The Timeway team");
    expect(String(payload.text)).toContain("The Timeway team");
    expect(String(payload.html)).not.toMatch(/AWstreams DMCC/i);
    expect(String(payload.text)).not.toMatch(/AWstreams DMCC/i);
  });
});
