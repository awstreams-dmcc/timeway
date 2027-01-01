import { describe, expect, it, vi } from "vitest";

import { pingReminderMonitor } from "../sendBookingReminders/monitorPing";

const URL_ = "https://hc-ping.com/abc";

describe("pingReminderMonitor", () => {
  it("is a no-op when the URL is unset or not https", async () => {
    const f = vi.fn();
    expect(await pingReminderMonitor("ok", "x", {}, f as never)).toBe(false);
    expect(await pingReminderMonitor("ok", "x", { TW_REMINDER_HEARTBEAT_URL: "http://a" }, f as never)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("pings the base URL on ok and /fail on fail", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true });
    const env = { TW_REMINDER_HEARTBEAT_URL: `${URL_}/` };
    expect(await pingReminderMonitor("ok", "b", env, f as never)).toBe(true);
    expect(await pingReminderMonitor("fail", "b", env, f as never)).toBe(true);
    expect(f.mock.calls[0][0]).toBe(URL_);
    expect(f.mock.calls[1][0]).toBe(`${URL_}/fail`);
  });
  it("never throws when the monitor is down", async () => {
    const f = vi.fn().mockRejectedValue(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await pingReminderMonitor("ok", "b", { TW_REMINDER_HEARTBEAT_URL: URL_ }, f as never)).toBe(false);
    spy.mockRestore();
  });
});
