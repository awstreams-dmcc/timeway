// TW-REMINDER-HEARTBEAT (t_370a9732): dead-man's-switch for sendBookingReminders.
// The monitor (Healthchecks.io) expects a ping every 5 min run; no ping within period+grace pages.
// Silent stops (cron not firing, route crashing, 403, deploy down) send nothing, so the monitor alerts.
// A silent-zero run pings /fail so it pages at once. Unset URL = no-op. Never throws, never delays sending long.

const PING_TIMEOUT_MS = 5000;

export type PingOutcome = "ok" | "fail";

export async function pingReminderMonitor(
  outcome: PingOutcome,
  body: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const base = env.TW_REMINDER_HEARTBEAT_URL;
  if (!base || !/^https:\/\//.test(base)) return false;
  const url = outcome === "fail" ? `${base.replace(/\/+$/, "")}/fail` : base.replace(/\/+$/, "");
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      body: body.slice(0, 10_000),
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    return res.ok;
  } catch (err) {
    console.error("sendBookingReminders monitor ping failed", err instanceof Error ? err.message : "unknown");
    return false;
  }
}
