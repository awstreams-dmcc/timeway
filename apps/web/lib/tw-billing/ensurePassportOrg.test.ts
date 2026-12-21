/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { type EnsureDeps, resolveExternalRef } from "./ensurePassportOrg";

const ORG = "22222222-2222-4222-8222-222222222222";
const PP = "33333333-3333-5333-8333-333333333333";

function setup() {
  const row = { externalRef: null as string | null, name: "Acme" };
  // Passport stand-in: org id is a pure function of the Timeway org id, like the real endpoint.
  const passportOrgs = new Set<string>();
  const fetchImpl = vi.fn(async (_u: URL, init: RequestInit) => {
    const { externalId } = JSON.parse(String(init.body));
    expect(externalId).toBe(ORG);
    passportOrgs.add(PP);
    return new Response(JSON.stringify({ organizationId: PP }), { status: 201 });
  });
  const deps: EnsureDeps = {
    passport: { baseUrl: "https://passport.test", serviceKey: "svc", fetchImpl: fetchImpl as never },
    readExternalRef: async () => ({ ...row }),
    storeExternalRef: async (_id, ref) => (row.externalRef ??= ref),
  };
  return { row, deps, fetchImpl, passportOrgs };
}

describe("resolveExternalRef", () => {
  it("provisions on first use, authenticated by the service key, and stores the ref", async () => {
    const { deps, fetchImpl, row } = setup();
    expect(await resolveExternalRef(ORG, deps)).toBe(PP);
    expect(row.externalRef).toBe(PP);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/provisioning/org");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer svc");
  });

  it("a second call does not call Passport again and creates no second org", async () => {
    const { deps, fetchImpl, passportOrgs } = setup();
    await resolveExternalRef(ORG, deps);
    expect(await resolveExternalRef(ORG, deps)).toBe(PP);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(passportOrgs.size).toBe(1);
  });

  it("two concurrent first calls both resolve to the same ref", async () => {
    const { deps, passportOrgs } = setup();
    const [a, b] = await Promise.all([resolveExternalRef(ORG, deps), resolveExternalRef(ORG, deps)]);
    expect(a).toBe(PP);
    expect(b).toBe(PP);
    expect(passportOrgs.size).toBe(1);
  });

  it("Passport down -> null (never a made-up ref), nothing stored", async () => {
    const { deps, row } = setup();
    deps.passport = { baseUrl: "https://passport.test", serviceKey: "svc", fetchImpl: (async () => new Response("{}", { status: 502 })) as never };
    expect(await resolveExternalRef(ORG, deps)).toBeNull();
    expect(row.externalRef).toBeNull();
  });
});
