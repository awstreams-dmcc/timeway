"use client";

import process from "node:process";
import { toAnalyticsLocale } from "@calcom/lib/analytics/locale";
import { useLazySession } from "@lib/hooks/useLazySession";
import { useEffect, useState } from "react";
import { identify, init } from "../../../../vendor/analytics/src/index";
import { useGeo } from "../../app/GeoContext";

/** WC-DX-3c-2: init the vendored client (same-origin /ingest) and identify after the session loads. */
function AnalyticsIdentifyInner() {
  const { data: session, status } = useLazySession();
  const { country } = useGeo();

  useEffect(() => {
    init({ key: process.env.NEXT_PUBLIC_POSTHOG_KEY, apiHost: "/ingest", product: "timeway" });
  }, []);

  const user = session?.user;
  const userId = user?.uuid;
  const orgId = user?.profile?.organizationId ?? user?.org?.id;
  const locale = toAnalyticsLocale(user?.locale);

  useEffect(() => {
    if (status !== "authenticated" || !userId || !locale) return;
    identify(String(userId), {
      orgId: orgId ? String(orgId) : "",
      locale,
      country: country && country !== "Unknown" ? country : null,
    });
  }, [status, userId, orgId, locale, country]);

  return null;
}

/**
 * PERF-5b-b (t_7fc429e4): the /api/auth/session read and the analytics init start after the window load
 * event plus an idle slot, not during hydration. Lighthouse's simulated LCP (lantern) counts every request
 * started before the observed LCP (229 ms in the booking-page trace: sprite, session, favicons all started
 * 199-217 ms), so the session fetch sat in the LCP critical path under 4x CPU / slow 4G. Identify is
 * analytics only, so a short delay is harmless.
 */
export function AnalyticsIdentify() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const go = () => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
        .requestIdleCallback;
      if (ric) ric(() => setReady(true), { timeout: 3000 });
      else window.setTimeout(() => setReady(true), 1000);
    };
    if (document.readyState === "complete") go();
    else {
      window.addEventListener("load", go, { once: true });
      return () => window.removeEventListener("load", go);
    }
  }, []);
  return ready ? <AnalyticsIdentifyInner /> : null;
}
