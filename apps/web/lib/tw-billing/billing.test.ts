/** @vitest-environment node */
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { type BillingDeps, loadBillingView } from "./billingView";
import { fetchPlan, type PassportConfig, planLabel } from "./entitlement";

const REF = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";

async function setup(planCode: string | null, over: Partial<{ typ: string; sub: string }> = {}) {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "k" };
  const token = await new SignJWT({
    ent: { organizationId: REF, product: "TIMEWAY", planCode, status: "ACTIVE" },
  })
    .setProtectedHeader({ alg: "RS256", kid: "k", typ: over.typ ?? "passport-entitlements+jwt" })
    .setIssuer("passport")
    .setSubject(over.sub ?? REF)
    .setExpirationTime("5m")
    .sign(privateKey);
  const cfg: PassportConfig = {
    baseUrl: "https://passport.test",
    serviceKey: "k",
    keys: createLocalJWKSet({ keys: [jwk] }),
    fetchImpl: vi.fn(async () => new Response(JSON.stringify({ token }), { status: 200 })) as never,
  };
  return cfg;
}

const deps = (over: Partial<BillingDeps> = {}, passport: PassportConfig | null = null): BillingDeps => ({
  listAdminOrgIds: async () => [],
  findMemberOrgId: async () => null,
  getExternalRef: async () => REF,
  passport,
  ...over,
});

describe("fetchPlan", () => {
  it("reads planCode from a verified snapshot", async () => {
    expect(await fetchPlan(REF, await setup("pro"))).toEqual({
      state: "ok",
      planCode: "pro",
      status: "ACTIVE",
    });
  });
  it("unreachable when Passport errors, never a default plan", async () => {
    const cfg = await setup("pro");
    cfg.fetchImpl = (async () => {
      throw new Error("down");
    }) as never;
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
    cfg.fetchImpl = (async () => new Response("no", { status: 502 })) as never;
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
    expect(await fetchPlan(REF, null)).toEqual({ state: "unreachable" });
  });
  it("rejects wrong token type and mismatched subject", async () => {
    expect(await fetchPlan(REF, await setup("pro", { typ: "JWT" }))).toEqual({ state: "unreachable" });
    expect(await fetchPlan(REF, await setup("pro", { sub: ORG }))).toEqual({ state: "unreachable" });
  });
  it("labels the four plans", () => {
    expect(["free", "pro", "studio", "business"].map(planLabel)).toEqual([
      "Free",
      "Pro",
      "Studio",
      "Business",
    ]);
  });
});

describe("loadBillingView", () => {
  it("unauthenticated -> login", async () => {
    expect(await loadBillingView(undefined, deps())).toEqual({ kind: "login" });
  });
  it("owner/admin -> admin page with plan", async () => {
    const v = await loadBillingView(1, deps({ listAdminOrgIds: async () => [ORG] }, await setup("business")));
    expect(v).toMatchObject({
      kind: "page",
      role: "admin",
      orgId: ORG,
      plan: { state: "ok", planCode: "business" },
    });
  });
  it("member -> member role, plan line only", async () => {
    const v = await loadBillingView(2, deps({ findMemberOrgId: async () => ORG }, await setup("free")));
    expect(v).toMatchObject({ kind: "page", role: "member", plan: { planCode: "free" } });
  });
  it("Passport unreachable -> error state", async () => {
    const v = await loadBillingView(1, deps({ listAdminOrgIds: async () => [ORG] }, null));
    expect(v).toMatchObject({ kind: "page", plan: { state: "unreachable" } });
  });
  it("no org -> notFound", async () => {
    expect(await loadBillingView(3, deps())).toEqual({ kind: "notFound" });
  });
});
