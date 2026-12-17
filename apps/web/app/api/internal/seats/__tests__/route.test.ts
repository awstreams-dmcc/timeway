import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  planCode: "pro" as string | null,
  members: 5,
  exists: true,
  calls: [] as string[],
}));

vi.mock("@calcom/prisma/tw-org-context", () => ({
  withTwOrg: async (_p: unknown, orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      organization: {
        findUnique: async () => {
          state.calls.push(`org:${orgId}`);
          return state.exists ? { planCode: state.planCode } : null;
        },
      },
      organizationMember: { count: async () => state.members },
    }),
}));
vi.mock("@calcom/prisma", () => ({ prisma: {} }));

import process from "node:process";
import { GET } from "../route";

const ORG = "11111111-1111-4111-8111-111111111111";
const url = (q: string) => `http://localhost/api/internal/seats${q}`;
const call = (q: string, secret?: string) =>
  GET(new NextRequest(url(q), { headers: secret ? { "x-tw-internal-secret": secret } : {} }));

describe("GET /api/internal/seats", () => {
  beforeEach(() => {
    process.env.TW_INTERNAL_SEATS_SECRET = "s3cret";
    Object.assign(state, { planCode: "pro", members: 5, exists: true, calls: [] });
  });

  it("503 when the secret is not configured", async () => {
    delete process.env.TW_INTERNAL_SEATS_SECRET;
    expect((await call(`?orgId=${ORG}`, "x")).status).toBe(503);
  });
  it("401 without header, 403 on wrong secret; no DB read either way", async () => {
    expect((await call(`?orgId=${ORG}`)).status).toBe(401);
    expect((await call(`?orgId=${ORG}`, "nope")).status).toBe(403);
    expect(state.calls).toEqual([]);
  });
  it("400 on a missing or non-uuid orgId", async () => {
    expect((await call("", "s3cret")).status).toBe(400);
    expect((await call("?orgId=abc", "s3cret")).status).toBe(400);
  });
  it("404 for an unknown org", async () => {
    state.exists = false;
    expect((await call(`?orgId=${ORG}`, "s3cret")).status).toBe(404);
  });
  it("Pro with 5 accepted members reports 2 extra seats at $8", async () => {
    const res = await call(`?orgId=${ORG}`, "s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      orgId: ORG,
      metered: true,
      plan: "pro",
      allowance: 3,
      accepted: 5,
      extraSeats: 2,
      extraSeatCents: 800,
      extraMonthlyCents: 1600,
    });
  });
  it("non-catalog plan is reported unmetered with 0 extra seats", async () => {
    state.planCode = "agency";
    const body = await (await call(`?orgId=${ORG}`, "s3cret")).json();
    expect(body).toMatchObject({ metered: false, plan: null, extraSeats: 0, accepted: 5 });
  });
});
