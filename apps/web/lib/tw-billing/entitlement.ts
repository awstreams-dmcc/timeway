/**
 * Read-only plan lookup for /settings/billing (t_a83acc90, CO.3).
 * The plan comes only from the Passport entitlement snapshot (RS256 JWT, claims ent.planCode / ent.status),
 * verified against Passport's JWKS. Timeway never calls Stripe and never guesses a plan: when Passport
 * cannot be reached or the snapshot does not verify, the result is `unreachable`.
 */

import process from "node:process";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export const ENTITLEMENT_TYP = "passport-entitlements+jwt";

export type PlanView =
  | { state: "ok"; planCode: string | null; status: string }
  /** Passport answered 404 ORGANIZATION_UNKNOWN: the org has no Passport record, so it is on the Free plan (t_f24df6c5). */
  | { state: "unknownOrg" }
  | { state: "unreachable" };

export type PassportConfig = {
  baseUrl: string;
  serviceKey: string;
  product?: string;
  fetchImpl?: typeof fetch;
  keys?: JWTVerifyGetKey;
  timeoutMs?: number;
};

export function passportConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PassportConfig | null {
  const baseUrl = env.PASSPORT_BASE_URL;
  const serviceKey = env.PASSPORT_TIMEWAY_SERVICE_KEY;
  return baseUrl && serviceKey ? { baseUrl, serviceKey } : null;
}

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  pro: "Pro",
  team: "Team",
  teams: "Teams",
  agency: "Agency",
  studio: "Studio",
  business: "Business",
};

/** Display name for a Passport planCode; an unknown code is shown as-is rather than mapped to a guess. */
export function planLabel(code: string | null): string | null {
  if (!code) return null;
  return PLAN_LABELS[code.toLowerCase()] ?? code;
}

let jwks: { url: string; keys: JWTVerifyGetKey } | null = null;
function keysFor(baseUrl: string): JWTVerifyGetKey {
  if (!jwks || jwks.url !== baseUrl) {
    jwks = { url: baseUrl, keys: createRemoteJWKSet(new URL("/.well-known/jwks.json", baseUrl)) };
  }
  return jwks.keys;
}

async function readErrorCode(res: Response): Promise<string | null> {
  try {
    const code = ((await res.json()) as { code?: unknown } | null)?.code;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

/** `orgRef` is the Passport organization id (Organization.externalRef on the Timeway side). */
export async function fetchPlan(orgRef: string, cfg: PassportConfig | null): Promise<PlanView> {
  if (!cfg) return { state: "unreachable" };
  const product = cfg.product ?? "TIMEWAY";
  const f = cfg.fetchImpl ?? fetch;
  try {
    const res = await f(new URL(`/entitlements/${encodeURIComponent(orgRef)}`, cfg.baseUrl), {
      headers: { authorization: `Bearer ${cfg.serviceKey}` },
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 4000),
      cache: "no-store",
    });
    if (!res.ok) {
      // Only a 404 whose machine code is ORGANIZATION_UNKNOWN means "no such org"; every other failure stays unreachable.
      if (res.status === 404 && (await readErrorCode(res)) === "ORGANIZATION_UNKNOWN")
        return { state: "unknownOrg" };
      return { state: "unreachable" };
    }
    const body = (await res.json()) as { token?: string };
    if (!body.token) return { state: "unreachable" };
    const { payload } = await jwtVerify(body.token, cfg.keys ?? keysFor(cfg.baseUrl), {
      issuer: "passport",
      typ: ENTITLEMENT_TYP,
      algorithms: ["RS256"],
    });
    const ent = payload.ent as
      | { organizationId?: string; product?: string; planCode?: string | null; status?: string }
      | undefined;
    if (!ent || ent.organizationId !== payload.sub || ent.organizationId !== orgRef)
      return { state: "unreachable" };
    if (ent.product && ent.product.toLowerCase() !== product.toLowerCase()) return { state: "unreachable" };
    return { state: "ok", planCode: ent.planCode ?? null, status: ent.status ?? "NONE" };
  } catch {
    return { state: "unreachable" };
  }
}
