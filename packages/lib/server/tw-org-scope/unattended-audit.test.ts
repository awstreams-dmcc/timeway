import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { TW_UNATTENDED_PLATFORM_REASONS } from "./unattended";

// t_e15a3c7a: every cron / tasker route and every secret-gated webhook that reads an RLS table
// runs under a reviewed platform scope. Behavioural proof (rows visible under FORCE RLS, none unwrapped)
// is packages/prisma/tw-unattended-platform.rls-test.ts.
const API = path.resolve(__dirname, "../../../../apps/web/app/api");

const WEBHOOK_ROUTES = [
  "whatsapp/buttons",
  "recorded-daily-video",
  "sync/helpscout",
  "webhook/app-credential",
  "metrics/calendar-sync",
  "salesos/booking-attendee",
];

function routes(dir: string): string[] {
  const root = path.join(API, dir);
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "__tests__" && existsSync(path.join(root, d.name, "route.ts")))
    .map((d) => `${dir}/${d.name}`);
}

describe("unattended routes run under a platform scope", () => {
  const all = [...routes("cron"), ...routes("tasks"), ...WEBHOOK_ROUTES];

  it.each(all)("%s is wrapped with a listed reason", (r) => {
    const src = readFileSync(path.join(API, r, "route.ts"), "utf8");
    const m = src.match(/withTwPlatformJob\(\s*"([^"]+)"/) ?? src.match(/runWithTwPlatform\(\s*"([^"]+)"/);
    expect(m, `${r} must use withTwPlatformJob`).toBeTruthy();
    expect(TW_UNATTENDED_PLATFORM_REASONS as readonly string[]).toContain(m![1]);
  });

  it("finds the cron routes it expects (guards against an empty directory scan)", () => {
    expect(routes("cron").length).toBeGreaterThanOrEqual(10);
    expect(routes("tasks").length).toBeGreaterThanOrEqual(2);
  });
});
