import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { signButtonPayload } from "@calcom/features/tw-whatsapp/payload";

// J6: the Whatsaff webhook route end to end (signature -> booking by uid -> state change -> reply to the attendee).
const WH_SECRET = "wh-secret-not-real";
const PAYLOAD_SECRET = "payload-secret-not-real";
const UID = "bk_8Xq2LmNp4RtV9wYz1aBcD";
const PHONE = "966501234567";

const state = vi.hoisted(() => ({
  booking: null as null | Record<string, unknown>,
  confirmCalls: 0,
  cancelCalls: 0,
  sent: [] as string[],
}));

vi.mock("app/api/defaultResponderForAppDir", () => ({ defaultResponderForAppDir: (h: unknown) => h }));
vi.mock("@calcom/lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@calcom/lib/constants")>()),
  WEBAPP_URL: "https://timeway.test",
}));
vi.mock("@calcom/features/tw-whatsapp/senderResolver", () => ({
  loadOrgSender: vi.fn(async () => null),
  configForOrg: (c: unknown) => c,
}));
vi.mock("@calcom/features/tw-whatsapp/sender", async (orig) => ({
  ...(await orig<typeof import("@calcom/features/tw-whatsapp/sender")>()),
  whatsaffConfigFromEnv: () => ({ baseUrl: "x", apiKey: "x", phoneNumberId: "x", templateNs: "x" }),
  whatsaffSend: vi.fn(async (_c: unknown, body: { messageText: string }) => {
    state.sent.push(body.messageText);
  }),
}));
vi.mock("@calcom/features/bookings/lib/handleCancelBooking", () => ({
  default: vi.fn(async () => {
    state.cancelCalls += 1;
    (state.booking as Record<string, unknown>).status = "CANCELLED";
  }),
}));
vi.mock("@calcom/prisma", () => ({
  default: {
    booking: { findUnique: vi.fn(async () => state.booking) },
    $executeRaw: vi.fn(async () => {
      const meta = (state.booking!.metadata ?? {}) as Record<string, unknown>;
      if (!meta.waConfirmedAt) {
        state.confirmCalls += 1;
        state.booking!.metadata = { ...meta, waConfirmedAt: "t" };
      }
    }),
  },
}));

import { POST } from "../route";

const post = (body: unknown, sign = true) => {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + createHmac("sha256", WH_SECRET).update(raw).digest("hex");
  const req = new Request("http://x/api/whatsapp/buttons", {
    method: "POST",
    body: raw,
    headers: sign ? { "x-webhook-signature-256": sig } : {},
  });
  return (POST as unknown as (r: Request, c: { params: Promise<object> }) => Promise<Response>)(req, {
    params: Promise.resolve({}),
  });
};
const tap = (action: "confirm" | "reschedule" | "cancel") => ({
  interactive_id: signButtonPayload(
    { action, bookingUid: UID, expiresAt: new Date(Date.now() + 3600_000) },
    PAYLOAD_SECRET
  ),
  senderNumber: PHONE,
});

describe("POST /api/whatsapp/buttons", () => {
  beforeEach(() => {
    process.env.TW_WA_WEBHOOK_SECRET = WH_SECRET;
    process.env.TW_WA_PAYLOAD_SECRET = PAYLOAD_SECRET;
    state.confirmCalls = 0;
    state.cancelCalls = 0;
    state.sent = [];
    state.booking = {
      uid: UID,
      twOrgId: null,
      status: "ACCEPTED",
      endTime: new Date(Date.now() + 86400_000),
      metadata: {},
      responses: {},
      attendees: [{ email: "a@example.com", phoneNumber: "+966 50 123 4567" }],
    };
  });

  it("confirm tap marks the booking confirmed once and replies; replay changes nothing", async () => {
    const r1 = await (await post(tap("confirm"))).json();
    expect(r1).toEqual({ status: "done", action: "confirm", changed: true });
    const r2 = await (await post(tap("confirm"))).json();
    expect(r2).toEqual({ status: "done", action: "confirm", changed: false });
    expect(state.confirmCalls).toBe(1);
    expect(state.sent).toEqual(["Thanks, your booking is confirmed.", "Your booking is already confirmed."]);
  });

  it("cancel tap cancels the booking once and confirms back; replay is a no-op", async () => {
    expect(await (await post(tap("cancel"))).json()).toEqual({ status: "done", action: "cancel", changed: true });
    expect(await (await post(tap("cancel"))).json()).toEqual({ status: "done", action: "cancel", changed: false });
    expect(state.booking!.status).toBe("CANCELLED");
    expect(state.cancelCalls).toBe(1);
    expect(state.sent[0]).toBe("Your booking has been cancelled.");
  });

  it("reschedule tap sends the reschedule link; unsigned requests get 403 and touch nothing", async () => {
    expect(await (await post(tap("reschedule"))).json()).toEqual({
      status: "done",
      action: "reschedule",
      changed: false,
    });
    expect(state.sent).toEqual([`Pick a new time here: https://timeway.test/reschedule/${UID}`]);
    const before = state.sent.length;
    const bad = await post(tap("cancel"), false);
    expect(bad.status).toBe(403);
    expect(state.cancelCalls).toBe(0);
    expect(state.sent.length).toBe(before);
  });
});
