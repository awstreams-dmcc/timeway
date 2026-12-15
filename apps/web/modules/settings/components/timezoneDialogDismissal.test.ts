import { describe, expect, it } from "vitest";

import {
  TIMEZONE_DIALOG_COOKIE,
  hideTimezoneDialogFor,
  isTimezoneDialogDismissed,
} from "./timezoneDialogDismissal";

// Minimal cookie jar: honours name=value and keeps the attributes for assertions.
function makeJar() {
  const store = new Map<string, string>();
  const attrs = new Map<string, string>();
  return {
    attrs,
    get cookie() {
      return Array.from(store.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
    set cookie(raw: string) {
      const [pair, ...rest] = raw.split(";");
      const idx = pair.indexOf("=");
      const name = pair.slice(0, idx).trim();
      store.set(name, pair.slice(idx + 1));
      attrs.set(name, rest.map((r) => r.trim()).join(";"));
    },
  };
}

describe("timezone dialog dismissal", () => {
  it("is not dismissed when no cookie exists", () => {
    expect(isTimezoneDialogDismissed(makeJar(), "Asia/Dubai")).toBe(false);
  });

  it("stays dismissed across navigations (new reads) for the same timezone", () => {
    const jar = makeJar();
    hideTimezoneDialogFor(jar, "Asia/Dubai", 7776000);
    for (let page = 0; page < 3; page++) {
      expect(isTimezoneDialogDismissed(jar, "Asia/Dubai")).toBe(true);
    }
  });

  it("scopes the cookie to the whole site so other pages see it", () => {
    const jar = makeJar();
    hideTimezoneDialogFor(jar, "America/New_York", 60);
    expect(jar.attrs.get(TIMEZONE_DIALOG_COOKIE)).toContain("path=/");
    expect(isTimezoneDialogDismissed(jar, "America/New_York")).toBe(true);
  });

  it("re-prompts when the detected timezone changes", () => {
    const jar = makeJar();
    hideTimezoneDialogFor(jar, "Asia/Dubai", 7776000);
    expect(isTimezoneDialogDismissed(jar, "Europe/London")).toBe(false);
  });

  it("ignores the legacy value-less cookie", () => {
    const jar = makeJar();
    jar.cookie = `${TIMEZONE_DIALOG_COOKIE}=1`;
    expect(isTimezoneDialogDismissed(jar, "Asia/Dubai")).toBe(false);
  });
});
