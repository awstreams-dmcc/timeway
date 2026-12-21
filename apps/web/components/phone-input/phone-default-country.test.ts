import { describe, expect, it } from "vitest";

import { countryFromTimezone, resolveDefaultCountry } from "./phone-default-country";

describe("resolveDefaultCountry", () => {
  it("uses the booker's browser-timezone country", () => {
    expect(resolveDefaultCountry({ browserTimeZone: "Africa/Cairo", hostCountry: "us" })).toBe("eg");
    expect(resolveDefaultCountry({ browserTimeZone: "Asia/Dubai", hostCountry: "us" })).toBe("ae");
  });
  it("falls back to the host's country when the timezone is unknown", () => {
    expect(resolveDefaultCountry({ browserTimeZone: "Mars/Olympus", hostCountry: "SA" })).toBe("sa");
    expect(resolveDefaultCountry({ browserTimeZone: null, hostCountry: "eg" })).toBe("eg");
  });
  it("is not hardcoded to us when anything resolves", () => {
    expect(resolveDefaultCountry({ hostCountry: "de" })).not.toBe("us");
  });
  it("only then uses the fallback, then us", () => {
    expect(resolveDefaultCountry({ fallback: "fr" })).toBe("fr");
    expect(resolveDefaultCountry({})).toBe("us");
  });
  it("maps timezone to country", () => {
    expect(countryFromTimezone("Asia/Calcutta")).toBe("in");
    expect(countryFromTimezone(undefined)).toBeNull();
  });
});
