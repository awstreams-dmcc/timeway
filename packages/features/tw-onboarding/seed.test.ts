import { describe, expect, it } from "vitest";
import { bookYourselfUrl, missingSeedEventTypes, ONBOARDING_EVENT_TYPES, ONBOARDING_STEP } from "./seed";

const t = (k: string) => `t:${k}`;

describe("WC-DX-10c timeway onboarding seed", () => {
  it("seeds exactly two visible event types on an empty account", () => {
    const out = missingSeedEventTypes([], t);
    expect(out.map(({ title, slug, length }) => ({ title, slug, length }))).toEqual([
      { title: "t:15min_meeting", slug: "15min", length: 15 },
      { title: "t:30min_meeting", slug: "30min", length: 30 },
    ]);
    expect(out.some((e) => "hidden" in e)).toBe(false);
  });

  it("J3-2: every default event type has a visible required phone field", () => {
    for (const e of missingSeedEventTypes([], t)) {
      const phone = e.bookingFields.find((f) => f.name === "attendeePhoneNumber");
      expect(phone).toMatchObject({ type: "phone", hidden: false, required: true });
    }
  });

  it("J3-2: every default event type carries the WhatsApp confirmation workflow", () => {
    const out = missingSeedEventTypes([], t);
    expect(out).toHaveLength(2);
    for (const e of out) {
      expect(e.metadata.twWhatsapp).toEqual({ enabled: true, confirmation: true, reminderWindows: [1440] });
    }
    // no shared mutable state between seeded types
    out[0].metadata.twWhatsapp.reminderWindows.push(60);
    expect(missingSeedEventTypes([], t)[1].metadata.twWhatsapp.reminderWindows).toEqual([1440]);
  });

  it("J3-2: the seed shape passes the metadata and booking-field schemas and keeps twWhatsapp", async () => {
    const { EventTypeMetaDataSchema, eventTypeBookingFields } = await import("../../prisma/zod-utils");
    for (const e of missingSeedEventTypes([], t)) {
      expect(EventTypeMetaDataSchema.parse(e.metadata)?.twWhatsapp?.confirmation).toBe(true);
      expect(eventTypeBookingFields.parse(e.bookingFields)[0]).toMatchObject({
        name: "attendeePhoneNumber",
        hidden: false,
      });
    }
  });

  it("is idempotent: a second run after the first creates nothing", () => {
    const first = missingSeedEventTypes([], t);
    expect(missingSeedEventTypes(first, t)).toEqual([]);
  });

  it("only fills the gap when the user already has one of the slugs", () => {
    expect(missingSeedEventTypes([{ slug: "30min" }, { slug: "demo" }], t).map((e) => e.slug)).toEqual([
      "15min",
    ]);
  });

  it("does nothing while the event-type list is still loading", () => {
    expect(missingSeedEventTypes(undefined, t)).toEqual([]);
  });

  it("keeps the onboarding-kit step ids and the i18n keys stable", () => {
    expect(ONBOARDING_STEP).toEqual({
      publishBookingPage: "publish_booking_page",
      bookYourself: "book_yourself",
    });
    expect(ONBOARDING_EVENT_TYPES.map((e) => e.titleKey)).toEqual(["15min_meeting", "30min_meeting"]);
  });

  it("builds a prefilled book-yourself link in both locales", () => {
    const en = bookYourselfUrl({
      bookerUrl: "https://timeway.co/",
      username: "sara",
      name: "Sara Ali",
      email: "sara@example.com",
    });
    expect(en).toBe("https://timeway.co/sara/15min?name=Sara+Ali&email=sara%40example.com");
    const ar = new URL(
      bookYourselfUrl({
        bookerUrl: "https://timeway.co",
        username: "sara",
        name: "سارة علي",
      }) ?? ""
    );
    expect(ar.pathname).toBe("/sara/15min");
    expect(ar.searchParams.get("name")).toBe("سارة علي");
    expect(ar.searchParams.has("lang")).toBe(false);
  });

  it("returns null without a username (no public page yet)", () => {
    expect(bookYourselfUrl({ bookerUrl: "https://timeway.co", username: null })).toBeNull();
  });
});
