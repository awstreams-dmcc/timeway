/** @vitest-environment node */
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { type BillingDeps, loadBillingView } from "./billingView";
import { fetchPlan, type PassportConfig, planLabel } from "./entitlement";

const REF = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const ORG = "22222222-2222-4222-8222-222222222222";

async function setup(planCode: string | null, over: Partial<{ typ: string; sub: string; status: string }> = {}) {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "k" };
  const token = await new SignJWT({
    ent: { organizationId: REF, product: "TIMEWAY", planCode, status: over.status ?? "ACTIVE" },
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
  isMemberOfOrg: async () => false,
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
  it("404 ORGANIZATION_UNKNOWN -> unknownOrg; other 404 codes, 5xx and network errors stay unreachable", async () => {
    const cfg = await setup("pro");
    const reply = (status: number, body: unknown) =>
      (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as never;
    cfg.fetchImpl = reply(404, {
      statusCode: 404,
      message: "Unknown organization",
      error: "Not Found",
      code: "ORGANIZATION_UNKNOWN",
    });
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unknownOrg" });
    cfg.fetchImpl = reply(404, { statusCode: 404, error: "Not Found", code: "PRODUCT_UNKNOWN" });
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
    cfg.fetchImpl = reply(404, "not json");
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
    cfg.fetchImpl = reply(500, { code: "ORGANIZATION_UNKNOWN" });
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
    cfg.fetchImpl = (async () => {
      throw new Error("down");
    }) as never;
    expect(await fetchPlan(REF, cfg)).toEqual({ state: "unreachable" });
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
    expect(await loadBillingView(undefined, ORG, deps())).toEqual({ kind: "login" });
  });
  it("owner/admin of the session org -> admin page with plan", async () => {
    const v = await loadBillingView(
      1,
      ORG,
      deps({ listAdminOrgIds: async () => [ORG] }, await setup("business"))
    );
    expect(v).toMatchObject({
      kind: "page",
      role: "admin",
      orgId: ORG,
      plan: { state: "ok", planCode: "business" },
    });
  });
  it("member of the session org -> member role, plan line only", async () => {
    const v = await loadBillingView(2, ORG, deps({ isMemberOfOrg: async () => true }, await setup("free")));
    expect(v).toMatchObject({ kind: "page", role: "member", plan: { planCode: "free" } });
  });
  it("admin elsewhere but member of the session org -> member, not admin", async () => {
    const v = await loadBillingView(
      1,
      ORG,
      deps({ listAdminOrgIds: async () => [OTHER], isMemberOfOrg: async () => true }, await setup("pro"))
    );
    expect(v).toMatchObject({ kind: "page", role: "member", orgId: ORG });
  });
  it("looks up the Passport ref for the session org only", async () => {
    const getExternalRef = vi.fn(async () => REF);
    await loadBillingView(
      1,
      ORG,
      deps({ listAdminOrgIds: async () => [OTHER, ORG], getExternalRef }, await setup("pro"))
    );
    expect(getExternalRef).toHaveBeenCalledWith(ORG);
  });
  it("Passport unreachable -> error state", async () => {
    const v = await loadBillingView(1, ORG, deps({ listAdminOrgIds: async () => [ORG] }, null));
    expect(v).toMatchObject({ kind: "page", plan: { state: "unreachable" } });
  });
  it("no session org, or not in the session org -> notFound", async () => {
    expect(await loadBillingView(3, null, deps())).toEqual({ kind: "notFound" });
    expect(await loadBillingView(3, ORG, deps())).toEqual({ kind: "notFound" });
  });
  it("meter: used units vs the plan allowance (WA-METER-b); none for Free or without a reader", async () => {
    const mk = async (plan: string, used?: () => Promise<number>) =>
      loadBillingView(
        1,
        ORG,
        deps(
          {
            listAdminOrgIds: async () => [ORG],
            ...(used ? { getUsedUnits: used, now: () => new Date("2026-12-18T00:00:00Z") } : {}),
          },
          await setup(plan)
        )
      );
    expect(await mk("pro", async () => 42)).toMatchObject({
      meter: { period: "2026-12", used: 42, allowance: 300 },
    });
    expect(await mk("team", async () => 7)).toMatchObject({ meter: { allowance: 1500 } });
    expect(await mk("teams", async () => 7)).toMatchObject({
      meter: { used: 7, allowance: 1500 },
    });
    expect(await mk("free", async () => 7)).toMatchObject({ meter: null });
    expect(await mk("pro")).toMatchObject({ meter: null });
  });
  it("meter while trialing is the separate trial cap (TW-TRIAL-WA-CAP)", async () => {
    const cfg = await setup("pro", { status: "TRIALING" });
    const v = await loadBillingView(
      1,
      ORG,
      deps(
        {
          listAdminOrgIds: async () => [ORG],
          getUsedUnits: async () => 250,
          getUsedSince: async () => 12,
          now: () => new Date("2026-12-18T00:00:00Z"),
        },
        cfg
      )
    );
    expect(v).toMatchObject({ meter: { trial: true, used: 12, allowance: 30 } });
  });
  it("unknown org -> page with Free seats and no subscription or invoices", async () => {
    const cfg = await setup("pro");
    cfg.fetchImpl = (async () =>
      new Response(JSON.stringify({ statusCode: 404, code: "ORGANIZATION_UNKNOWN" }), {
        status: 404,
      })) as never;
    const v = await loadBillingView(
      1,
      ORG,
      deps({ listAdminOrgIds: async () => [ORG], countMembers: async () => 1 }, cfg)
    );
    expect(v).toMatchObject({
      kind: "page",
      role: "admin",
      plan: { state: "unknownOrg" },
      sub: null,
      invoices: [],
      meter: null,
      seats: { plan: "free", accepted: 1 },
    });
  });
});
