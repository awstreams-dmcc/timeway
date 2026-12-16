/**
 * J10 acceptance (Speed & health), docs/acceptance/timeway-v1.md on awasfie/salesos main.
 *
 *   Journey:  open the booking page on 4G and run the three-city check.
 *   PASS:     LCP <= 2.5 s on the booking page, no console errors, uptime probe green,
 *             HTTPS and custom-domain (if configured) valid.
 *
 * Drives the real production build in CI against the CI Postgres (QA-org shape: a fresh host + event type per run,
 * test tenants only). No live key, no prod write. The only outside call is a read-only TLS handshake to the public
 * hostname(s) in J10_TLS_HOSTS (workflow sets timeway.co); the per-city latency part of the three-city check is
 * gated separately by booking-perf.yml (Globalping), so it is not repeated here.
 */
import { expect, request as pwRequest } from "@playwright/test";
import { connect } from "node:tls";

import { test } from "./lib/fixtures";

const LCP_MAX_MS = Number(process.env.J10_LCP_MAX_MS || 2500);
// "4G": Chrome DevTools' Fast 4G preset (9 Mbps down, 1.6 Mbps up, 150 ms RTT); mobile viewport.
const FOUR_G = { offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.6 * 1024 * 1024) / 8 };
const TLS_HOSTS = (process.env.J10_TLS_HOSTS || "").split(",").map((h) => h.trim()).filter(Boolean);
const MIN_CERT_DAYS = Number(process.env.J10_MIN_CERT_DAYS || 7);

function certDaysLeft(host: string): Promise<{ daysLeft: number; authorized: boolean; authError?: string }> {
  return new Promise((resolve, reject) => {
    const s = connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 15000 }, () => {
      const cert = s.getPeerCertificate();
      const out = {
        daysLeft: (new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000,
        authorized: s.authorized,
        authError: s.authorizationError ? String(s.authorizationError) : undefined,
      };
      s.end();
      resolve(out);
    });
    s.once("timeout", () => {
      s.destroy();
      reject(new Error(`TLS handshake to ${host} timed out`));
    });
    s.once("error", reject);
  });
}

test.describe("J10 acceptance: speed & health", () => {
  test.use({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true });

  test("booking page on 4G: LCP <= 2.5 s, no console errors, health probe green, HTTPS valid", async ({
    page,
    users,
  }) => {
    test.setTimeout(150_000);
    const host = await users.create({
      name: "J10 Host",
      overrideDefaultEventTypes: true,
      eventTypes: [{ title: "30-min intro", slug: "j10-intro", length: 30 }],
    });
    const url = `/${host.username}/j10-intro`;

    // 1. uptime probe green (the Coolify/uptime target: 200 only when the app reaches Postgres).
    // Fresh context: the project-level storageState cookies have no domain for a bare API context.
    const request = await pwRequest.newContext({ baseURL: process.env.NEXT_PUBLIC_WEBAPP_URL, storageState: undefined });
    const health = await request.get("/api/health");
    expect(health.status(), "uptime probe /api/health").toBe(200);
    expect((await health.json()).status).toBe("ok");
    await request.dispose();

    // 2. open the booking page on 4G, collect LCP and console output.
    const consoleErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(`console.error: ${m.text()} (${m.location().url})`);
    });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.clearBrowserCache");
    await cdp.send("Network.emulateNetworkConditions", FOUR_G);
    await page.addInitScript(() => {
      (window as unknown as { __lcp: number }).__lcp = 0;
      new PerformanceObserver((list) => {
        const e = list.getEntries().at(-1);
        if (e) (window as unknown as { __lcp: number }).__lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });

    const res = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    expect(res?.status(), `GET ${url}`).toBe(200);
    // The booking page is usable when the month grid shows a bookable day (J3 starts here).
    await expect(page.locator('[data-testid="day"][data-disabled="false"]').first(), `bookable day; console: ${consoleErrors.join(" | ")}`).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    // LCP is final after the first input or page hide; a synthetic tap on the body finalizes it.
    await page.touchscreen.tap(5, 5);
    const lcp = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);
    console.log(`J10 LCP ${Math.round(lcp)} ms (max ${LCP_MAX_MS}) on ${url}`);
    expect(lcp, "LCP measured").toBeGreaterThan(0);
    expect(lcp, `LCP ${Math.round(lcp)} ms on 4G`).toBeLessThanOrEqual(LCP_MAX_MS);
    expect(consoleErrors, "console errors on the booking page").toEqual([]);

    // 3. HTTPS valid on the public host(s) and every configured custom domain (J10_TLS_HOSTS, comma separated).
    for (const h of TLS_HOSTS) {
      const c = await certDaysLeft(h);
      expect(c.authorized, `${h} certificate trusted (${c.authError ?? "ok"})`).toBe(true);
      expect(c.daysLeft, `${h} certificate days left`).toBeGreaterThan(MIN_CERT_DAYS);
    }
  });
});
