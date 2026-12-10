// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import authKeys from "./authKeys.json";
import notFoundKeys from "./notFoundKeys.json";
import { EXTRA_KEYS, REPO_ROOT, scanKeys, scanNotFoundKeys } from "./scanAuthKeys.mjs";

const en = JSON.parse(readFileSync(join(REPO_ROOT, "packages/i18n/locales/en/common.json"), "utf8"));

describe("auth page translation allow-list (UX13.3-4)", () => {
  it("covers every t(\"literal\") key in the login/signup view tree (regenerate with scanAuthKeys.mjs --write)", () => {
    const scanned = scanKeys();
    expect(scanned.filter((k) => !authKeys.includes(k))).toEqual([]);
  });

  it("has no key that is missing from common.json", () => {
    expect(authKeys.filter((k) => !(k in en))).toEqual([]);
  });

  it("includes the login error messages and the signup FEATURES table", () => {
    for (const k of [
      "incorrect_email_password",
      "incorrect_2fa_code",
      "something_went_wrong",
      "please_try_again_and_contact_us",
      "account_created_with_identity_provider",
      ...EXTRA_KEYS,
    ]) {
      expect(authKeys).toContain(k);
    }
  });

  it("is a small fraction of common.json", () => {
    expect(authKeys.length).toBeLessThan(300);
  });

  it("not-found allow-list covers notFoundClient.tsx and every 404_* key, and stays small", () => {
    expect(scanNotFoundKeys().filter((k) => !notFoundKeys.includes(k))).toEqual([]);
    expect(notFoundKeys.length).toBeLessThan(60);
    for (const k of ["404_page_not_found", "page_doesnt_exist", "404_the_user"]) expect(notFoundKeys).toContain(k);
  });
});
