import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "salesos-secret-not-real";
const state = vi.hoisted(() => ({ outcome: "replaced" as string, calls: [] as string[][] }));

vi.mock("app/api/defaultResponderForAppDir", () => ({ defaultResponderForAppDir: (h: unknown) => h }));
vi.mock("@calcom/lib/server/tw-org-scope/unattended", () => ({
  withTwPlatformJob: (_n: string, h: unknown) => h,
}));
vi.mock("@calcom/prisma", () => ({ default: {} }));
vi.mock("@calcom/features/tw-whatsapp/attendeeEmail", () => ({
  replacePlaceholderAttendeeEmail: vi.fn(async (_p: unknown, uid: string, email: string) => {
    state.calls.push([uid, email]);
    return state.outcome;
  }),
}));

import { POST } from "../route";

// Same signing code as salesos TimewayProvider.updateAttendeeEmail.
const sign = (raw: string, secret = SECRET) =>
  `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
const req = (raw: string, sig?: string) =>
  new Request("http://t/api/salesos/booking-attendee", {
    method: "POST",
    headers: { "content-type": "application/json", ...(sig ? { "x-webhook-signature-256": sig } : {}) },
    body: raw,
  }) as never;
const call = (r: unknown) => (POST as unknown as (r: unknown) => Promise<Response>)(r);

describe("POST /api/salesos/booking-attendee", () => {
  beforeEach(() => {
    process.env.TIMEWAY_SALESOS_SECRET = SECRET;
    state.outcome = "replaced";
    state.calls = [];
  });
  const raw = JSON.stringify({ bookingUid: "bk1", email: "lead@example.com" });

  it("200 and writes the email on a valid signature", async () => {
    const res = await call(req(raw, sign(raw)));
    expect(res.status).toBe(200);
    expect(state.calls).toEqual([["bk1", "lead@example.com"]]);
  });
  it("401 on bad, missing, wrong-secret and unprefixed signatures; nothing written", async () => {
    for (const sig of [undefined, "sha256=deadbeef", sign(raw, "other"), sign(raw).slice(7)]) {
      expect((await call(req(raw, sig))).status).toBe(401);
    }
    expect(state.calls).toEqual([]);
  });
  it("401 when the secret env is unset", async () => {
    delete process.env.TIMEWAY_SALESOS_SECRET;
    expect((await call(req(raw, sign(raw)))).status).toBe(401);
  });
  it("401 when the body was altered after signing", async () => {
    const sig = sign(raw);
    expect(
      (await call(req(JSON.stringify({ bookingUid: "bk1", email: "evil@example.com" }), sig))).status
    ).toBe(401);
  });
  it("400 on invalid email or shape (signed)", async () => {
    for (const bad of [{ bookingUid: "bk1", email: "nope" }, { email: "a@b.co" }]) {
      const r = JSON.stringify(bad);
      expect((await call(req(r, sign(r)))).status).toBe(400);
    }
  });
  it("404 unknown booking, 409 real attendee already on it, 200 repeat", async () => {
    state.outcome = "not_found";
    expect((await call(req(raw, sign(raw)))).status).toBe(404);
    state.outcome = "not_placeholder";
    expect((await call(req(raw, sign(raw)))).status).toBe(409);
    state.outcome = "already";
    expect((await call(req(raw, sign(raw)))).status).toBe(200);
  });
});
