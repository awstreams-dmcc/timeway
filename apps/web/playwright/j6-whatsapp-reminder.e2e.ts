/**
 * J6 acceptance (WhatsApp reminder + buttons), docs/acceptance/timeway-v1.md on awasfie/salesos main.
 *
 *   Journey:  book a slot 2 h ahead; wait for the reminder; tap "confirm" on the WhatsApp reminder.
 *   PASS:     reminder arrives at the configured offset in the right language; the confirm button records the response.
 *
 * The run drives the real app: the real cron route (POST /api/cron/sendBookingReminders) and the real inbound
 * button webhook (POST /api/whatsapp/buttons) against the CI Postgres. Whatsaff is replaced by a local HTTP mock
 * (WHATSAFF_API_URL, set by the workflow), so no live key, no Meta call and no production write is involved.
 * Fixtures are the QA-org shape: a fresh Timeway org + host + event type per run (test tenants only).
 */
import { expect, request as pwRequest } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { twOrgIdForBooking } from "./fixtures/twOrg";
import { test } from "./lib/fixtures";

const MOCK_PORT = Number(process.env.J6_WHATSAFF_MOCK_PORT || 4010);
const PAYLOAD_SECRET = process.env.TW_WA_PAYLOAD_SECRET;
const WEBHOOK_SECRET = process.env.TW_WA_WEBHOOK_SECRET;
const CRON_KEY = process.env.CRON_API_KEY;
const WINDOW_MIN = 120; // "configured offset": the per-event-type reminder window chosen on the settings screen.

type Captured = { headers: IncomingMessage["headers"]; body: Record<string, any> };

function startWhatsaffMock(): Promise<{ server: Server; calls: Captured[] }> {
  const calls: Captured[] = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body: Record<string, any> = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        /* keep empty */
      }
      if (req.method === "POST" && req.url === "/api/whatsapp/send") {
        calls.push({ headers: req.headers, body });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: { wa_message_id: `wamid.j6-${calls.length}` } }));
        return;
      }
      res.writeHead(404).end();
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(MOCK_PORT, "127.0.0.1", () => resolve({ server, calls }));
  });
}

const sign = (raw: string) => `sha256=${createHmac("sha256", WEBHOOK_SECRET as string).update(raw).digest("hex")}`;

async function tap(
  request: import("@playwright/test").APIRequestContext,
  interactiveId: string,
  senderNumber: string
) {
  const raw = JSON.stringify({ interactive_id: interactiveId, senderNumber });
  const res = await request.post("/api/whatsapp/buttons", {
    data: raw,
    headers: { "content-type": "application/json", "x-webhook-signature-256": sign(raw) },
  });
  return { status: res.status(), json: (await res.json()) as Record<string, any> };
}

test.describe("J6 acceptance: WhatsApp reminder + buttons", () => {
  test.skip(
    !PAYLOAD_SECRET || !WEBHOOK_SECRET || !CRON_KEY || !process.env.WHATSAFF_API_URL,
    "J6 needs WHATSAFF_API_URL, TW_WA_PAYLOAD_SECRET, TW_WA_WEBHOOK_SECRET and CRON_API_KEY (set by .github/workflows/j6-acceptance.yml)"
  );
  test.describe.configure({ mode: "serial" });

  let mock: { server: Server; calls: Captured[] };

  test.beforeAll(async () => {
    mock = await startWhatsaffMock();
  });
  test.afterAll(async () => {
    await new Promise((r) => mock?.server.close(r));
  });
  let api: import("@playwright/test").APIRequestContext;
  test.beforeAll(async () => {
    // Fresh context: the project-level storageState has no cookies we want on cron/webhook calls.
    api = await pwRequest.newContext({ baseURL: process.env.NEXT_PUBLIC_WEBAPP_URL, storageState: undefined });
  });
  test.afterAll(async () => {
    await api?.dispose();
  });
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("book 2 h ahead -> reminder at the configured offset in the guest's language -> confirm tap is recorded", async ({
    users,
  }) => {
    const request = api;
    expect(new URL(process.env.WHATSAFF_API_URL as string).port).toBe(String((mock.server.address() as AddressInfo).port));

    const host = await users.create({
      name: "J6 Host",
      overrideDefaultEventTypes: true,
      eventTypes: [{ title: "30-min intro", slug: "j6-intro", length: 30 }],
    });
    const eventType = host.eventTypes[0];
    if (!eventType) throw new Error("event type not created");
    // Settings screen output (J6): reminder at 120 minutes before the start.
    await prisma.eventType.update({
      where: { id: eventType.id },
      data: { metadata: { twWhatsapp: { enabled: true, confirmation: true, reminderWindows: [WINDOW_MIN] } } },
    });
    const twOrgId = await twOrgIdForBooking(host.id, eventType.id);

    // Two guests, two languages. Phones are fake test numbers; the mock never leaves the runner.
    const guests = [
      { name: "Sara Test", phone: "+201000000061", sender: "201000000061", locale: "ar", lang: "ar" },
      { name: "Sam Test", phone: "+971500000062", sender: "971500000062", locale: "en", lang: "en" },
    ] as const;

    // "Book a slot 2 h ahead": start inside the 120-min window, booked earlier than the window opened
    // (a booking made inside the window never gets that window's reminder, by design).
    // Distinct start per guest: the DB derives a unique idempotency key from host+start+end.
    const bookings = [];
    for (const [n, g] of guests.entries()) {
      const start = new Date(Date.now() + (WINDOW_MIN - 1 - n * 31) * 60_000);
      bookings.push(
        await prisma.booking.create({
          data: {
            uid: `j6-${g.lang}-${Date.now()}`,
            title: "30-min intro",
            startTime: start,
            endTime: new Date(start.getTime() + 30 * 60_000),
            createdAt: new Date(Date.now() - 3 * 60 * 60_000),
            status: BookingStatus.ACCEPTED,
            twOrgId,
            user: { connect: { id: host.id } },
            eventType: { connect: { id: eventType.id } },
            attendees: {
              create: { name: g.name, email: `${g.lang}.j6@example.com`, timeZone: "Africa/Cairo", phoneNumber: g.phone, locale: g.locale },
            },
          },
        })
      );
    }

    // Wait for the reminder: the 5-minute cron tick, run once now.
    const cron = await request.post("/api/cron/sendBookingReminders", { headers: { authorization: CRON_KEY as string } });
    expect(cron.status()).toBe(200);
    const cronJson = await cron.json();
    expect(cronJson.whatsapp.failures).toEqual([]);

    // Reminder arrived once per booking, from the configured sender, with the right template and language.
    for (const [i, g] of guests.entries()) {
      const sends = mock.calls.filter((c) => c.body.contact_no === g.sender && c.body.messageType === "template");
      expect(sends, `reminder for ${g.lang} guest`).toHaveLength(1);
      const { headers, body } = sends[0];
      expect(headers["x-api-key"]).toBe(process.env.WHATSAFF_API_KEY);
      expect(body.whatsapp_phone_number_id).toBe(process.env.WHATSAFF_SENDER_PHONE_NUMBER_ID);
      expect(body.templateName).toBe("tw_booking_reminder_v1");
      expect(body.languageCode).toBe(g.lang);
      expect(body.biz_opaque_callback_data).toBe(`tw:${bookings[i].uid}`);
      const bodyParams = (body.templateComponents as any[]).find((c) => c.type === "body").parameters.map((p: any) => p.text);
      expect(bodyParams[0]).toBe(g.name);
      // {{2}} names the host: "<title> with <host>" (AR: "مع"), t_04e09502.
      expect(bodyParams[1]).toBe(g.lang === "ar" ? "30-min intro مع J6 Host" : "30-min intro with J6 Host");
      if (g.lang === "ar") expect(bodyParams[2]).toMatch(/[\u0600-\u06FF]/); // Arabic date text
      else expect(bodyParams[2]).not.toMatch(/[\u0600-\u06FF]/);
      const buttons = (body.templateComponents as any[]).filter((c) => c.type === "button");
      expect(buttons.map((b) => b.index)).toEqual(["0", "1", "2"]);
      expect(buttons.map((b) => b.parameters[0].payload.split(":")[1])).toEqual(["confirm", "reschedule", "cancel"]);
    }

    // The same cron tick again must not send a second reminder (claim row).
    const before = mock.calls.length;
    await request.post("/api/cron/sendBookingReminders", { headers: { authorization: CRON_KEY as string } });
    expect(mock.calls.length).toBe(before);

    // Tap "confirm" on the Arabic reminder.
    const ar = guests[0];
    const arSend = mock.calls.find((c) => c.body.contact_no === ar.sender && c.body.messageType === "template");
    const confirmPayload = (arSend?.body.templateComponents as any[]).find((c) => c.type === "button" && c.index === "0")
      .parameters[0].payload as string;

    // A stranger forwarding the reminder cannot act on the booking.
    const stranger = await tap(request, confirmPayload, "971500009999");
    expect(stranger.json).toMatchObject({ status: "rejected", reason: "sender_mismatch" });
    expect((await prisma.booking.findUnique({ where: { uid: bookings[0].uid } }))?.metadata).toBeNull();

    const first = await tap(request, confirmPayload, ar.sender);
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ status: "done", action: "confirm", changed: true });

    // The confirm button records the response on that booking only.
    const confirmed = await prisma.booking.findUnique({ where: { uid: bookings[0].uid } });
    expect((confirmed?.metadata as Record<string, unknown>)?.waConfirmedAt).toEqual(expect.any(String));
    expect(confirmed?.status).toBe(BookingStatus.ACCEPTED);
    const other = await prisma.booking.findUnique({ where: { uid: bookings[1].uid } });
    expect(other?.metadata).toBeNull();

    // The guest gets the session reply on the same number, in the booking's language (Arabic);
    // a second tap changes nothing. (t_a089ca3e)
    await expect
      .poll(() => mock.calls.some((c) => c.body.messageType === "text" && c.body.contact_no === ar.sender && /تأكيد/.test(c.body.messageText)))
      .toBe(true);
    expect(
      mock.calls.some((c) => c.body.messageType === "text" && c.body.contact_no === ar.sender && /confirmed/i.test(c.body.messageText))
    ).toBe(false);
    const second = await tap(request, confirmPayload, ar.sender);
    expect(second.json).toEqual({ status: "done", action: "confirm", changed: false });
    const again = await prisma.booking.findUnique({ where: { uid: bookings[0].uid } });
    expect((again?.metadata as Record<string, unknown>)?.waConfirmedAt).toBe(
      (confirmed?.metadata as Record<string, unknown>)?.waConfirmedAt
    );

    // A tampered payload and an unsigned webhook are refused.
    const bad = await tap(request, confirmPayload.replace(/.$/, (c) => (c === "A" ? "B" : "A")), ar.sender);
    expect(bad.json).toMatchObject({ status: "rejected", reason: "bad_signature" });
    const unsigned = await request.post("/api/whatsapp/buttons", { data: { interactive_id: confirmPayload, senderNumber: ar.sender } });
    expect(unsigned.status()).toBe(403);
  });
});
