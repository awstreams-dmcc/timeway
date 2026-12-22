import { afterEach, describe, expect, it, vi } from "vitest";

import { getDailyAppKeys } from "./getDailyAppKeys";
import { isDailyEnabled } from "./isDailyEnabled";

vi.mock("../../_utils/getAppKeysFromSlug", () => ({
  default: vi.fn(async () => {
    throw new Error("getAppKeysFromSlug must not be called while Daily is off");
  }),
}));

describe("Daily provider switch", () => {
  const original = process.env.DAILY_PROVIDER_ENABLED;
  afterEach(() => {
    if (original === undefined) delete process.env.DAILY_PROVIDER_ENABLED;
    else process.env.DAILY_PROVIDER_ENABLED = original;
    vi.resetModules();
  });

  it("is off when the flag is unset, even with a placeholder DAILY_API_KEY", () => {
    delete process.env.DAILY_PROVIDER_ENABLED;
    process.env.DAILY_API_KEY = "placeholder-not-a-real-key";
    expect(isDailyEnabled()).toBe(false);
  });

  it("is on only for the exact value true", () => {
    process.env.DAILY_PROVIDER_ENABLED = "true";
    expect(isDailyEnabled()).toBe(true);
    process.env.DAILY_PROVIDER_ENABLED = "1";
    expect(isDailyEnabled()).toBe(false);
  });

  it("getDailyAppKeys throws without touching the DB or Daily when off", async () => {
    delete process.env.DAILY_PROVIDER_ENABLED;
    await expect(getDailyAppKeys()).rejects.toThrow(/disabled/);
  });

  it("metadata is not global and not installed when off", async () => {
    delete process.env.DAILY_PROVIDER_ENABLED;
    vi.resetModules();
    const { metadata } = await import("../_metadata");
    expect(metadata.isGlobal).toBe(false);
    expect(metadata.installed).toBe(false);
  });
});
