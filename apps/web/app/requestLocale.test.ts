import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ headers: new Headers(), cookieLocale: null as string | null }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
  cookies: async () => ({ getAll: () => [] }),
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn }));
// getLocale resolves token locale (cookie/session) first, then Accept-Language; model both.
vi.mock("@calcom/features/auth/lib/getLocale", () => ({
  getLocale: async (req: { headers: Record<string, string> }) =>
    state.cookieLocale ?? (req.headers["accept-language"]?.split(",")[0].split("-")[0] || "en"),
}));
vi.mock("@lib/i18n/getBookingPageLocale", () => ({ getBookingPageLocale: async () => null }));

import { getRequestLocale } from "./requestLocale";

const run = async (path: string | null, accept?: string, cookieLocale: string | null = null) => {
  state.headers = new Headers();
  if (path) state.headers.set("x-tw-pathname", path);
  if (accept) state.headers.set("accept-language", accept);
  state.cookieLocale = cookieLocale;
  return getRequestLocale();
};

describe("getRequestLocale: /ar prefix forces Arabic (TW-AR-LOCALE-1)", () => {
  beforeEach(() => {
    state.cookieLocale = null;
  });

  it.each(["/ar/privacy", "/ar/terms", "/ar/booking/x", "/ar"])("%s is ar/rtl with no headers", async (p) => {
    expect(await run(p)).toMatchObject({ locale: "ar", direction: "rtl" });
  });

  it.each([
    "/ar/privacy",
    "/ar/terms",
  ])("%s stays ar/rtl with Accept-Language en and an en cookie", async (p) => {
    expect(await run(p, "en")).toMatchObject({ locale: "ar", direction: "rtl" });
    expect(await run(p, "en", "en")).toMatchObject({ locale: "ar", direction: "rtl" });
  });

  it.each(["/privacy", "/terms"])("%s keeps the visitor's language", async (p) => {
    expect(await run(p, "en")).toMatchObject({ locale: "en", direction: "ltr" });
    expect(await run(p, "ar")).toMatchObject({ locale: "ar", direction: "rtl" });
    expect(await run(p, "ar", "en")).toMatchObject({ locale: "en", direction: "ltr" });
  });

  it("does not treat /arabic or /archive as the prefix", async () => {
    expect(await run("/arabic", "en")).toMatchObject({ locale: "en" });
    expect(await run("/archive/x", "en")).toMatchObject({ locale: "en" });
  });
});
