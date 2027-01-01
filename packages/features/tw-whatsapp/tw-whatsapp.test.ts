import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { handleButtonEvent, verifyWebhookSignature, type BookingForAction, type ButtonDeps } from "./buttons";
import { signButtonPayload, verifyButtonPayload } from "./payload";
import { recordBookingWamid, wamidsOf } from "./wamids";
import { buildNoticeSend, sendWhatsappNotice, buildConfirmationSend, sendWhatsappConfirmation, buildReminderSend, normalizePhone, renderedFields, sendWhatsappReminder, whatsaffConfigFromEnv } from "./sender";
import { ALL_CONFIRMATION_V2_TEMPLATES, ALL_CANCELLED_TEMPLATES, ALL_RESCHEDULED_TEMPLATES, ALL_CONFIRMATION_TEMPLATES, ALL_REMINDER_TEMPLATES, BUTTON_ORDER, pickLang, reminderSendComponents } from "./templates";
import committedMetaTemplates from "./templates.meta.json";
import committedConfirmationV2 from "./templates.confirmation_v2.meta.json";
import committedConfirmation from "./templates.confirmation.meta.json";
import committedRescheduled from "./templates.rescheduled.meta.json";
import committedCancelled from "./templates.cancelled.meta.json";

const SECRET = "test-secret-not-real";
const NOW = new Date("2026-11-01T08:00:00Z");
const START = new Date("2026-11-02T08:00:00Z");
const UID = "bk_8Xq2LmNp4RtV9wYz1aBcD";

describe("payload sign/verify", () => {
  it("round-trips every action in the fixed format", () => {
    for (const action of BUTTON_ORDER) {
      const p = signButtonPayload({ action, bookingUid: UID, expiresAt: START }, SECRET);
      expect(p).toMatch(new RegExp(`^tw:${action}:${UID}:${START.getTime() / 1000}:[A-Za-z0-9_-]{22}$`));
      expect(p.length).toBeLessThanOrEqual(128);
      expect(verifyButtonPayload(p, SECRET, NOW)).toEqual({ ok: true, action, bookingUid: UID, expiresAt: START });
    }
  });

  it("rejects tampered action, uid, expiry and wrong secret", () => {
    const p = signButtonPayload({ action: "confirm", bookingUid: UID, expiresAt: START }, SECRET);
    const [, , uid, exp, sig] = p.split(":");
    expect(verifyButtonPayload(`tw:cancel:${uid}:${exp}:${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyButtonPayload(`tw:confirm:other_uid:${exp}:${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyButtonPayload(`tw:confirm:${uid}:${Number(exp) + 3600}:${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyButtonPayload(p, "other-secret", NOW)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects expired and malformed payloads", () => {
    const p = signButtonPayload({ action: "confirm", bookingUid: UID, expiresAt: START }, SECRET);
    expect(verifyButtonPayload(p, SECRET, START)).toEqual({ ok: false, reason: "expired" });
    for (const bad of ["", "tw:confirm", "xx:confirm:a:1:b", "tw:delete:a:1:b", "tw:confirm:a b:1:s", "tw:confirm:a:abc:s", 42, null, "x".repeat(200)]) {
      expect(verifyButtonPayload(bad, SECRET, NOW)).toEqual({ ok: false, reason: "malformed" });
    }
    expect(verifyButtonPayload(p, "", NOW)).toEqual({ ok: false, reason: "malformed" });
  });

  it("refuses to sign without a secret or with an unsafe uid", () => {
    expect(() => signButtonPayload({ action: "confirm", bookingUid: UID, expiresAt: START }, "")).toThrow();
    expect(() => signButtonPayload({ action: "confirm", bookingUid: "a:b", expiresAt: START }, SECRET)).toThrow();
  });
});

describe("templates", () => {
  it("EN and AR are UTILITY with confirm/reschedule/cancel quick replies in order", () => {
    expect(ALL_REMINDER_TEMPLATES.map((t) => t.language)).toEqual(["en", "ar"]);
    for (const t of ALL_REMINDER_TEMPLATES) {
      expect(t.category).toBe("UTILITY");
      const buttons = t.components.find((c) => c.type === "BUTTONS")?.buttons as Array<{ type: string; text: string }>;
      expect(buttons).toHaveLength(3);
      expect(buttons.every((b) => b.type === "QUICK_REPLY" && b.text.length <= 25)).toBe(true);
      const body = t.components.find((c) => c.type === "BODY") as { text: string };
      expect(body.text.match(/\{\{\d\}\}/g)).toEqual(["{{1}}", "{{2}}", "{{3}}"]);
    }
  });

  it("send components carry one payload per button at the matching index", () => {
    const c = reminderSendComponents({ name: "A\nB", title: "T", when: "" }, { confirm: "p0", reschedule: "p1", cancel: "p2" });
    expect(c[0]).toEqual({ type: "body", parameters: [{ type: "text", text: "A B" }, { type: "text", text: "T" }, { type: "text", text: "-" }] });
    expect(c.slice(1)).toEqual([0, 1, 2].map((i) => ({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: `p${i}` }] })));
  });

  it("picks Arabic only for ar locales", () => {
    expect(pickLang("ar")).toBe("ar");
    expect(pickLang("ar-SA")).toBe("ar");
    expect(pickLang("en")).toBe("en");
    expect(pickLang(null)).toBe("en");
  });
});

describe("sender", () => {
  const cfg = { apiUrl: "https://wa.example", apiKey: "k", senderId: "sender-1", payloadSecret: SECRET };
  const booking = { uid: UID, title: "Consultation", startTime: START, attendee: { name: "Sara", phone: "+966 50 123 4567", locale: "ar", timeZone: "Asia/Riyadh" } };

  it("config is null unless all four env names are set", () => {
    expect(whatsaffConfigFromEnv({})).toBeNull();
    expect(whatsaffConfigFromEnv({ WHATSAFF_API_URL: "https://x/", WHATSAFF_API_KEY: "k", WHATSAFF_SENDER_PHONE_NUMBER_ID: "s", TW_WA_PAYLOAD_SECRET: "p" })).toEqual({ apiUrl: "https://x", apiKey: "k", senderId: "s", payloadSecret: "p" });
  });

  it("normalizes phones", () => {
    expect(normalizePhone("+966 50 123 4567")).toBe("966501234567");
    expect(normalizePhone("00971501234567")).toBe("971501234567");
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });

  it("builds an AR template send with ledger tag and verifiable payloads", () => {
    const body = buildReminderSend(booking, SECRET)!;
    expect(body).toMatchObject({ contact_no: "966501234567", messageType: "template", templateName: "tw_booking_reminder_v1", languageCode: "ar", biz_opaque_callback_data: `tw:${UID}` });
    const comps = body.templateComponents as Array<{ parameters: Array<{ payload?: string }> }>;
    const actions = comps.slice(1).map((c) => verifyButtonPayload(c.parameters[0].payload, SECRET, NOW));
    expect(actions.map((a) => a.ok && a.action)).toEqual(["confirm", "reschedule", "cancel"]);
  });

  it("AR locale picks the ar template; body params 2 and 3 carry host and booker-tz time", () => {
    const body = buildReminderSend({ ...booking, hostName: "Omar" }, SECRET)!;
    expect(body.languageCode).toBe("ar");
    const p = (body.templateComponents as Array<{ type: string; parameters: Array<{ text: string }> }>)[0].parameters.map((x) => x.text);
    expect(p).toHaveLength(3);
    expect(p[0]).toBe("Sara");
    expect(p[1]).toBe("Consultation مع Omar");
    expect(p[2]).toContain("Asia/Riyadh");
  });

  it("EN and unknown/missing locales fall back to the en template, with host and booker-tz time", () => {
    for (const locale of ["en", "en-GB", "fr", "", null]) {
      const body = buildReminderSend({ ...booking, hostName: "Omar", attendee: { ...booking.attendee, locale, timeZone: "Asia/Dubai" } }, SECRET)!;
      expect(body.languageCode).toBe("en");
      const p = (body.templateComponents as Array<{ parameters: Array<{ text: string }> }>)[0].parameters.map((x) => x.text);
      expect(p).toHaveLength(3);
      expect(p[1]).toBe("Consultation with Omar");
      expect(p[2]).toContain("Asia/Dubai");
    }
    const noHost = buildReminderSend(booking, SECRET)!;
    expect((noHost.templateComponents as Array<{ parameters: Array<{ text: string }> }>)[0].parameters[1].text).toBe("Consultation");
  });

  it("skips without phone or config, posts x-api-key to /api/whatsapp/send", async () => {
    expect(await sendWhatsappReminder({ ...booking, attendee: { ...booking.attendee, phone: null } }, cfg)).toBe("skipped");
    expect(await sendWhatsappReminder(booking, null)).toBe("skipped");
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { id: "m1" } }) }));
    expect(await sendWhatsappReminder(booking, cfg, f)).toBe("sent");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://wa.example/api/whatsapp/send");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("k");
    expect(JSON.parse(init.body as string).whatsapp_phone_number_id).toBe("sender-1");
    const bad = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    expect(await sendWhatsappReminder(booking, cfg, bad)).toBe("failed");
  });
});

describe("button handler mapping", () => {
  const phone = "966501234567";
  function deps(over: Partial<BookingForAction> = {}) {
    const b: BookingForAction = { uid: UID, status: "ACCEPTED", endTime: START, metadata: { a: 1 }, attendeePhones: ["+966 50 123 4567"], attendeeEmail: "s@example.com", ...over };
    const d = {
      findBooking: vi.fn(async (uid: string) => (uid === UID ? b : null)),
      markConfirmed: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      rescheduleUrl: (uid: string) => `https://timeway.co/reschedule/${uid}`,
      reply: vi.fn(async () => undefined),
      now: () => NOW,
    } satisfies ButtonDeps;
    return d;
  }
  const ev = (action: "confirm" | "reschedule" | "cancel", from = phone) => ({
    interactive_id: signButtonPayload({ action, bookingUid: UID, expiresAt: START }, SECRET),
    senderNumber: from,
  });

  it("confirm sets the flag once (idempotent)", async () => {
    const d = deps();
    expect(await handleButtonEvent(ev("confirm"), SECRET, d)).toEqual({ status: "done", action: "confirm", changed: true });
    expect(d.markConfirmed).toHaveBeenCalledWith(UID, { a: 1 }, NOW);
    const d2 = deps({ metadata: { waConfirmedAt: NOW.toISOString() } });
    expect(await handleButtonEvent(ev("confirm"), SECRET, d2)).toEqual({ status: "done", action: "confirm", changed: false });
    expect(d2.markConfirmed).not.toHaveBeenCalled();
  });

  it("cancel maps to the cancel handler once; already-cancelled is a no-op", async () => {
    const d = deps();
    expect(await handleButtonEvent(ev("cancel"), SECRET, d)).toEqual({ status: "done", action: "cancel", changed: true });
    expect(d.cancel).toHaveBeenCalledWith(UID, "s@example.com");
    const d2 = deps({ status: "CANCELLED" });
    expect(await handleButtonEvent(ev("cancel"), SECRET, d2)).toEqual({ status: "done", action: "cancel", changed: false });
    expect(d2.cancel).not.toHaveBeenCalled();
  });

  it("reschedule replies with the existing reschedule page", async () => {
    const d = deps();
    expect(await handleButtonEvent(ev("reschedule"), SECRET, d)).toEqual({ status: "done", action: "reschedule", changed: false });
    expect(d.reply).toHaveBeenCalledWith(phone, `Pick a new time here: https://timeway.co/reschedule/${UID}`);
  });

  it("ignores non-timeway messages and rejects forged, expired, unknown or foreign-sender taps", async () => {
    const d = deps();
    expect(await handleButtonEvent({ interactive_id: "status_confirm", senderNumber: phone }, SECRET, d)).toEqual({ status: "ignored", reason: "not_timeway" });
    expect(await handleButtonEvent({ textContent: "hi" }, SECRET, d)).toEqual({ status: "ignored", reason: "not_timeway" });
    expect(await handleButtonEvent(null, SECRET, d)).toEqual({ status: "ignored", reason: "not_timeway" });
    expect(await handleButtonEvent(ev("confirm"), "other", d)).toEqual({ status: "rejected", reason: "bad_signature" });
    expect(await handleButtonEvent(ev("cancel", "971500000000"), SECRET, d)).toEqual({ status: "rejected", reason: "sender_mismatch" });
    const late = { ...d, now: () => START };
    expect(await handleButtonEvent(ev("cancel"), SECRET, late)).toEqual({ status: "rejected", reason: "expired" });
    const other = signButtonPayload({ action: "cancel", bookingUid: "missing", expiresAt: START }, SECRET);
    expect(await handleButtonEvent({ interactive_id: other, senderNumber: phone }, SECRET, d)).toEqual({ status: "rejected", reason: "booking_not_found" });
    expect(d.cancel).not.toHaveBeenCalled();
    expect(d.markConfirmed).not.toHaveBeenCalled();
  });

  it("replies in the booking's locale (ar -> Arabic, en/unknown -> English)", async () => {
    const ar = deps({ attendeeLocale: "ar" });
    await handleButtonEvent(ev("confirm"), SECRET, ar);
    expect(ar.reply).toHaveBeenCalledWith(phone, "شكراً لك، تم تأكيد موعدك.");
    const ar2 = deps({ attendeeLocale: "ar-EG" });
    await handleButtonEvent(ev("reschedule"), SECRET, ar2);
    expect(ar2.reply).toHaveBeenCalledWith(phone, `اختر موعداً جديداً من هنا: https://timeway.co/reschedule/${UID}`);
    const ar3 = deps({ attendeeLocale: "ar", status: "CANCELLED" });
    await handleButtonEvent(ev("cancel"), SECRET, ar3);
    expect(ar3.reply).toHaveBeenCalledWith(phone, "تم إلغاء هذا الموعد مسبقاً.");
    const en = deps({ attendeeLocale: "en" });
    await handleButtonEvent(ev("confirm"), SECRET, en);
    expect(en.reply).toHaveBeenCalledWith(phone, "Thanks, your booking is confirmed.");
  });

  it("reminder body uses the event type title, not the mixed-language booking title", () => {
    const base = { uid: UID, title: "Team call بين MD Test وRR Four", eventTitle: "Team call", hostName: "MD Test", startTime: START };
    const en = buildReminderSend({ ...base, attendee: { name: "S", phone: "+966501234567", locale: "en", timeZone: "Asia/Riyadh" } }, SECRET) as { templateComponents: Array<{ parameters: Array<{ text: string }> }> };
    expect(en.templateComponents[0].parameters[1].text).toBe("Team call with MD Test");
    const ar = buildReminderSend({ ...base, attendee: { name: "S", phone: "+966501234567", locale: "ar", timeZone: "Asia/Riyadh" } }, SECRET) as typeof en;
    expect(ar.templateComponents[0].parameters[1].text).toBe("Team call مع MD Test");
  });
});

describe("webhook signature", () => {
  it("accepts only the INT-4 sha256 header for the exact body", () => {
    const body = '{"a":1}';
    const sig = `sha256=${createHmac("sha256", "whs").update(body).digest("hex")}`;
    expect(verifyWebhookSignature(body, sig, "whs")).toBe(true);
    expect(verifyWebhookSignature(`${body} `, sig, "whs")).toBe(false);
    expect(verifyWebhookSignature(body, sig, undefined)).toBe(false);
    expect(verifyWebhookSignature(body, null, "whs")).toBe(false);
    expect(verifyWebhookSignature(body, "sha256=00", "whs")).toBe(false);
  });
});

describe("Meta submission payloads", () => {
  it("templates.meta.json matches the template definitions", () => {
    expect(committedMetaTemplates).toEqual(ALL_REMINDER_TEMPLATES);
  });
});

describe("renderedFields (send log, t_b7261a92)", () => {
  it.each([["ar-EG", "ar"], ["en", "en"]])("locale %s logs lang %s with the rendered title and date", (locale, lang) => {
    const b = { uid: UID, title: "Consult", startTime: START, attendee: { name: "S", phone: "+971500005345", locale, timeZone: "Asia/Dubai" } };
    const body = buildReminderSend(b, SECRET)!;
    const f = renderedFields(body);
    expect(f.lang).toBe(lang);
    expect(f.title).toContain("Consult");
    expect(f.when).toContain("Asia/Dubai");
  });
});

describe("tw_booking_confirmation_v1 (t_4998b64c)", () => {
  const booking = {
    uid: UID,
    title: "x",
    eventTitle: "Consultation",
    startTime: START,
    hostName: "Dr Noor",
    attendee: { name: "Sara", phone: "+966 50 123 4567", locale: "ar", timeZone: "Asia/Riyadh" },
  };

  it("is UTILITY, en+ar, no promo words, mirrors the approved text, committed json matches", () => {
    expect(ALL_CONFIRMATION_TEMPLATES.map((t) => t.language)).toEqual(["en", "ar"]);
    for (const t of ALL_CONFIRMATION_TEMPLATES) {
      expect(t.name).toBe("tw_booking_confirmation_v1");
      expect(t.category).toBe("UTILITY");
      expect(JSON.stringify(t)).not.toMatch(/offer|discount|sale|promo|%|free/i);
    }
    expect(committedConfirmation).toEqual(JSON.parse(JSON.stringify(ALL_CONFIRMATION_TEMPLATES)));
  });

  it("sends once, with the ledger tag, and logs rendered title/date/language", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { wa_message_id: "wamid.X" } }) }));
    const cfg = { apiUrl: "https://w.example", apiKey: "k", senderId: "1", payloadSecret: "s" };
    expect(buildConfirmationSend({ ...booking, attendee: { ...booking.attendee, phone: null } }, "s")).toBeNull();
    expect(await sendWhatsappConfirmation({ ...booking, attendee: { ...booking.attendee, email: "info@awstreams.com" }, joinUrl: "https://meet.example/x" }, cfg, fetchImpl, { v2: false })).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(2); // v1 template + plain email follow-up
    const sent = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(sent.templateName).toBe("tw_booking_confirmation_v1");
    expect(sent.languageCode).toBe("ar");
    expect(sent.biz_opaque_callback_data).toBe(`tw:${UID}`);
    expect(sent.templateComponents[0].parameters.map((p: { text: string }) => p.text)).toEqual([
      "Dr Noor",
      "Consultation",
      expect.stringContaining("Asia/Riyadh"),
      "https://meet.example/x",
    ]);
    expect(sent.templateComponents[1]).toMatchObject({ type: "button", index: "0" });
    const line = String(log.mock.calls[0][0]);
    expect(line).toContain("tw-wa-confirmation whatsaff_response");
    expect(line).toContain('"lang":"ar"');
    expect(line).toContain("Consultation");
    expect(line).toContain("wamid.X");
    log.mockRestore();
  });
});

describe("tw_booking_rescheduled_v1 / tw_booking_cancelled_v1 (t_9497ddcc)", () => {
  const booking = {
    uid: UID,
    title: "x",
    eventTitle: "Consultation",
    startTime: START,
    hostName: "Dr Noor",
    attendee: { name: "Sara", phone: "+971 52 558 5345", locale: "ar", timeZone: "Asia/Dubai" },
  };

  it("are UTILITY, en+ar, three body params, variables never last, committed json matches", () => {
    const sets = [
      [ALL_RESCHEDULED_TEMPLATES, committedRescheduled, "tw_booking_rescheduled_v1"],
      [ALL_CANCELLED_TEMPLATES, committedCancelled, "tw_booking_cancelled_v1"],
    ] as const;
    for (const [all, committed, name] of sets) {
      expect(all.map((t) => t.language)).toEqual(["en", "ar"]);
      for (const t of all) {
        expect(t.name).toBe(name);
        expect(t.category).toBe("UTILITY");
        expect(JSON.stringify(t)).not.toMatch(/offer|discount|sale|promo|%|free/i);
        const text = (t.components[0] as { text: string }).text;
        expect(text).toMatch(/\{\{1\}\}.*\{\{2\}\}.*\{\{3\}\}/s);
        expect(text).not.toMatch(/\{\{\d\}\}\.?$/);
      }
      expect(committed).toEqual(JSON.parse(JSON.stringify(all)));
    }
  });

  it("sends once per call with the booker's language, ledger tag and no buttons", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { wa_message_id: "wamid.N" } }) }));
    const cfg = { apiUrl: "https://w.example", apiKey: "k", senderId: "1", payloadSecret: "s" };
    expect(buildNoticeSend("cancelled", { ...booking, attendee: { ...booking.attendee, phone: null } })).toBeNull();
    for (const [kind, name, lang] of [["rescheduled", "tw_booking_rescheduled_v1", "ar"], ["cancelled", "tw_booking_cancelled_v1", "en"]] as const) {
      fetchImpl.mockClear();
      const b = { ...booking, attendee: { ...booking.attendee, locale: lang } };
      expect(await sendWhatsappNotice(kind, b, cfg, fetchImpl)).toBe("sent");
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const sent = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, { body: string }])[1].body);
      expect(sent.templateName).toBe(name);
      expect(sent.languageCode).toBe(lang);
      expect(sent.contact_no).toBe("971525585345");
      expect(sent.biz_opaque_callback_data).toBe(`tw:${UID}`);
      expect(sent.templateComponents).toHaveLength(1);
      expect(sent.templateComponents[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Dr Noor", "Consultation", expect.stringContaining("Asia/Dubai")]);
    }
    expect(log.mock.calls.map((c) => String(c[0])).join("\n")).toContain("wamid.N");
    log.mockRestore();
  });

  it("a failed send reports failed, never throws; no config skips", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const cfg = { apiUrl: "https://w.example", apiKey: "k", senderId: "1", payloadSecret: "s" };
    const bad = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({}) }));
    expect(await sendWhatsappNotice("cancelled", booking, cfg, bad)).toBe("failed");
    expect(await sendWhatsappNotice("cancelled", booking, null)).toBe("skipped");
    log.mockRestore();
  });
});

describe("tw_booking_confirmation_v2 + email button (t_0d0c93e6)", () => {
  const booking = {
    uid: UID, title: "x", eventTitle: "Consultation", startTime: START, hostName: "Dr Noor",
    attendee: { name: "Sara", phone: "+966 50 123 4567", locale: "en", timeZone: "Asia/Riyadh" },
  };
  const phone = "966501234567";
  const emailEv = (from = phone) => ({ interactive_id: signButtonPayload({ action: "email", bookingUid: UID, expiresAt: START }, SECRET), senderNumber: from });
  const textEv = (textContent: string, from = phone, context_source: string | null = "timeway") => ({ textContent, senderNumber: from, context_source, context_id: "wamid.X" });
  const mkDeps = (over: Partial<BookingForAction> = {}, resend = vi.fn(async (_u: string, _e: string) => true)) => {
    const b: BookingForAction = { uid: UID, status: "ACCEPTED", endTime: START, metadata: {}, attendeePhones: ["+966 50 123 4567"], attendeeEmail: "info@awstreams.com", ...over };
    return { resend, d: { findBooking: vi.fn(async () => b), findBookingByContextWamid: vi.fn(async () => b), markConfirmed: vi.fn(), cancel: vi.fn(), rescheduleUrl: (u: string) => u, reply: vi.fn(async () => undefined), replaceEmailAndResend: resend, now: () => NOW } satisfies ButtonDeps };
  };

  it("v2 template = v1 body + two quick replies, committed json matches", () => {
    for (const t of ALL_CONFIRMATION_V2_TEMPLATES) {
      expect(t.name).toBe("tw_booking_confirmation_v2");
      const btns = t.components.find((c) => c.type === "BUTTONS") as { buttons: Array<{ type: string }> };
      expect(btns.buttons).toHaveLength(2);
      expect(btns.buttons.every((x) => x.type === "QUICK_REPLY")).toBe(true);
    }
    expect(committedConfirmationV2).toEqual(JSON.parse(JSON.stringify(ALL_CONFIRMATION_V2_TEMPLATES)));
  });

  it("send uses v1 by default and v2 (two signed payloads) when opted in", () => {
    const v1 = buildConfirmationSend(booking, SECRET)!;
    expect(v1.templateName).toBe("tw_booking_confirmation_v1");
    const v2 = buildConfirmationSend(booking, SECRET, { v2: true })!;
    expect(v2.templateName).toBe("tw_booking_confirmation_v2");
    const btn = (v2.templateComponents as Array<{ type: string; index?: string; parameters: Array<{ payload: string }> }>).filter((c) => c.type === "button");
    expect(btn.map((c) => c.index)).toEqual(["0", "1"]);
    expect(verifyButtonPayload(btn[0].parameters[0].payload, SECRET, NOW)).toMatchObject({ ok: true, action: "reschedule" });
    expect(verifyButtonPayload(btn[1].parameters[0].payload, SECRET, NOW)).toMatchObject({ ok: true, action: "email" });
  });

  it("email tap asks for the address and changes nothing", async () => {
    const { d, resend } = mkDeps();
    expect(await handleButtonEvent(emailEv(), SECRET, d)).toEqual({ status: "done", action: "email", changed: false });
    expect(d.reply).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/email/i));
    expect(resend).not.toHaveBeenCalled();
  });

  it("valid free-text email replaces the attendee email and re-sends", async () => {
    const { d, resend } = mkDeps();
    expect(await handleButtonEvent(textEv("  Sara@Example.com. "), SECRET, d)).toEqual({ status: "done", action: "email", changed: true });
    expect(d.findBookingByContextWamid).toHaveBeenCalledWith("wamid.X");
    expect(resend).toHaveBeenCalledWith(UID, "sara@example.com");
    expect(d.reply).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("sara@example.com"));
  });

  it("invalid emails are rejected without touching the booking", async () => {
    for (const bad of ["hello", "a@b", "two@a.com three@b.com", "a@b..com", "..x@a.com", "x@a.com\nBcc: y@z.com", "<script>@a.com", "a".repeat(400) + "@a.com"]) {
      const { d, resend } = mkDeps();
      expect(await handleButtonEvent(textEv(bad), SECRET, d)).toEqual({ status: "rejected", reason: "invalid_email" });
      expect(resend).not.toHaveBeenCalled();
    }
  });

  it("text without Timeway context, with no booking, or from another phone is ignored/rejected", async () => {
    const a = mkDeps();
    expect(await handleButtonEvent(textEv("a@b.com", phone, null), SECRET, a.d)).toEqual({ status: "ignored", reason: "not_timeway" });
    expect(a.d.findBookingByContextWamid).not.toHaveBeenCalled();
    const n = mkDeps(); n.d.findBookingByContextWamid.mockResolvedValueOnce(null as never);
    expect(await handleButtonEvent(textEv("a@b.com"), SECRET, n.d)).toEqual({ status: "ignored", reason: "no_booking" });
    const w = mkDeps({ attendeePhones: ["+971500000000"] });
    expect(await handleButtonEvent(textEv("a@b.com"), SECRET, w.d)).toEqual({ status: "rejected", reason: "sender_mismatch" });
    expect(w.resend).not.toHaveBeenCalled();
  });

  it("resend failure is reported to the attendee, not thrown", async () => {
    const f = mkDeps({}, vi.fn(async () => { throw new Error("smtp"); }));
    expect(await handleButtonEvent(textEv("a@b.com"), SECRET, f.d)).toEqual({ status: "rejected", reason: "resend_failed" });
    expect(f.d.reply).toHaveBeenCalledTimes(1);
  });

  it("a reply with no context id, or whose context wamid matches no booking (wrong booking), changes nothing", async () => {
    const a = mkDeps();
    expect(await handleButtonEvent({ ...textEv("a@b.com"), context_id: undefined }, SECRET, a.d)).toEqual({ status: "ignored", reason: "no_context" });
    expect(a.d.findBookingByContextWamid).not.toHaveBeenCalled();
    const lookup = vi.fn(async (w: string) => (w === "wamid.MINE" ? ({ uid: UID, status: "ACCEPTED", endTime: START, metadata: {}, attendeePhones: ["+966 50 123 4567"], attendeeEmail: "info@awstreams.com" } as BookingForAction) : null));
    const { resend, d } = mkDeps();
    const deps = { ...d, findBookingByContextWamid: lookup };
    expect(await handleButtonEvent({ ...textEv("a@b.com"), context_id: "wamid.OTHER" }, SECRET, deps)).toEqual({ status: "ignored", reason: "no_booking" });
    expect(resend).not.toHaveBeenCalled();
    expect(await handleButtonEvent({ ...textEv("a@b.com"), context_id: "wamid.MINE" }, SECRET, deps)).toMatchObject({ status: "done", changed: true });
    expect(resend).toHaveBeenCalledWith(UID, "a@b.com");
  });
});

describe("email replace is once-only (t_0d0c93e6)", () => {
  it("a booking that already has a real attendee email is not overwritten or re-mailed", async () => {
    const b: BookingForAction = { uid: UID, status: "ACCEPTED", endTime: START, metadata: {}, attendeePhones: ["+966 50 123 4567"], attendeeEmail: "real@person.com" };
    const resend = vi.fn(async () => true);
    const reply = vi.fn(async () => undefined);
    const d = { findBooking: vi.fn(async () => b), findBookingByContextWamid: vi.fn(async () => b), markConfirmed: vi.fn(), cancel: vi.fn(), rescheduleUrl: (u: string) => u, reply, replaceEmailAndResend: resend, now: () => NOW } satisfies ButtonDeps;
    const ev = { textContent: "new@x.com", senderNumber: "966501234567", context_source: "timeway", context_id: "wamid.X" };
    expect(await handleButtonEvent(ev, SECRET, d)).toEqual({ status: "done", action: "email", changed: false });
    expect(resend).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledTimes(1);
  });
});

describe("v1 follow-up text and wamid link (t_0d0c93e6)", () => {
  const cfg = { apiUrl: "https://w.example", apiKey: "k", senderId: "1", payloadSecret: "s" };
  const booking = { uid: UID, title: "x", eventTitle: "C", startTime: START, hostName: "H", attendee: { name: "S", phone: "+966501234567", locale: "en", timeZone: "Asia/Riyadh", email: "info@awstreams.com" } };
  const mkFetch = () => { let n = 0; return vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { wa_message_id: `wamid.${++n}` } }) })); };

  it("v2 not approved: v1 template then a plain text asking for the email; both wamids recorded", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const f = mkFetch(); const rec = vi.fn(async () => true);
    expect(await sendWhatsappConfirmation(booking, cfg, f, { v2: false, recordWamid: rec })).toBe("sent");
    const bodies = f.mock.calls.map((c) => JSON.parse((c as unknown as [string, { body: string }])[1].body));
    expect(bodies[0].templateName).toBe("tw_booking_confirmation_v1");
    expect(bodies[1]).toMatchObject({ messageType: "text", contact_no: "966501234567", biz_opaque_callback_data: `tw:${UID}` });
    expect(bodies[1].messageText).toMatch(/email/i);
    expect(rec.mock.calls).toEqual([[UID, "wamid.1"], [UID, "wamid.2"]]);
  });

  it("v2 approved: one send, no follow-up text", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const f = mkFetch();
    await sendWhatsappConfirmation(booking, cfg, f, { v2: true });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("a failed template send sends no follow-up", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const f = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    expect(await sendWhatsappConfirmation(booking, cfg, f, { v2: false })).toBe("failed");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("real-email booking: one send, no follow-up text, even with v2 off or on (t_53347baa A)", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const real = { ...booking, attendee: { ...booking.attendee, email: "sara@example.com" } };
    const f = mkFetch();
    expect(await sendWhatsappConfirmation(real, cfg, f, { v2: false })).toBe("sent");
    expect(f).toHaveBeenCalledTimes(1);
    const f2 = mkFetch();
    await sendWhatsappConfirmation(real, cfg, f2, { v2: true });
    expect(f2).toHaveBeenCalledTimes(1);
    expect(JSON.parse((f2.mock.calls[0] as unknown as [string, { body: string }])[1].body).templateName).toBe("tw_booking_confirmation_v1");
  });

  it("recordBookingWamid is one atomic jsonb_set update, skips dupes in SQL, and never throws", async () => {
    const exec = vi.fn(async (..._a: unknown[]) => 1);
    const prisma = { $executeRaw: exec };
    expect(await recordBookingWamid(prisma, UID, "wamid.A")).toBe(true);
    expect(exec).toHaveBeenCalledTimes(1);
    const [strings, ...vals] = exec.mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join("?");
    expect(sql).toMatch(/jsonb_set/);
    expect(sql).toMatch(/@>/);
    expect(sql).not.toMatch(/DELETE|DROP|TRUNCATE/i);
    expect(vals).toContain(UID);
    expect(vals).toContain("wamid.A");
    expect(await recordBookingWamid({ $executeRaw: async () => { throw new Error("db"); } }, UID, "x")).toBe(false);
    expect(await recordBookingWamid(prisma, UID, undefined)).toBe(false);
    expect(exec).toHaveBeenCalledTimes(1);
  });
});
