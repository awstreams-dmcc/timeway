/**
 * Passport org for a Timeway org (t_56e5eea5, CO.3). Timeway's Organization.externalRef is the Passport
 * organization id; an org created inside Timeway (sign-up) has none, so billing answered 502 / "could not load plan".
 *
 * Decision: LAZY, on the first billing read or call, not at org creation. Why: (1) sign-up must never fail or slow
 * down because Passport is down; (2) it also repairs every org that already exists without a manual step;
 * (3) there is one code path for all three creators (sign-up, personal org, createOrganization).
 *
 * Idempotent on both sides: Passport's POST /provisioning/org derives the Passport org id from (TIMEWAY, Timeway org id),
 * so a repeat or concurrent call returns the same org; Timeway stores it only while externalRef is still NULL.
 */
import type { PassportConfig } from "./entitlement";

export type EnsureDeps = {
  readExternalRef: (orgId: string) => Promise<{ externalRef: string | null; name: string } | null>;
  /** Writes only when externalRef is still NULL; returns the value that is stored afterwards. */
  storeExternalRef: (orgId: string, ref: string) => Promise<string>;
  passport: PassportConfig | null;
};

export async function resolveExternalRef(orgId: string, deps: EnsureDeps): Promise<string | null> {
  const org = await deps.readExternalRef(orgId);
  if (!org) return null;
  if (org.externalRef) return org.externalRef;
  const cfg = deps.passport;
  if (!cfg) return null;
  const f = cfg.fetchImpl ?? fetch;
  try {
    const res = await f(new URL("/provisioning/org", cfg.baseUrl), {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.serviceKey}`, "content-type": "application/json" },
      body: JSON.stringify({ externalId: orgId, name: org.name.slice(0, 200) || orgId }),
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[tw-billing] passport org ensure failed status=${res.status}`);
      return null;
    }
    const id = ((await res.json()) as { organizationId?: unknown }).organizationId;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    return await deps.storeExternalRef(orgId, id);
  } catch (err) {
    console.error(`[tw-billing] passport org ensure failed ${err instanceof Error ? err.name : "UnknownError"}`);
    return null;
  }
}
