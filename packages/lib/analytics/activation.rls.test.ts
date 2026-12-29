import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getTwOrgContext, runWithTwOrg } from "../../prisma/tw-org-context";
import { captureFirstBookingReceived } from "./activation";

/**
 * t_68b4c4a7 / origin t_3c081316 (PR #472): Booking is forced-RLS, so the first-booking count only sees
 * rows when it runs inside `runWithTwOrg(orgId, ...)`. An unscoped findMany returns 0 rows and the
 * `activation` event never fires.
 *
 * The fake DB below behaves like the forced-RLS table: it returns rows only when the ambient org
 * context equals the org that owns them, and records whether each call was scoped.
 */
const ORG = "5f94bad6-0000-4000-8000-000000000001";
const OTHER_ORG = "5f94bad6-0000-4000-8000-000000000002";
const env = { host: "https://ph.example/", key: "phc_test" };

function makeRlsDb(ownedRows: number) {
  const calls: { scopedOrg: string | null }[] = [];
  const findMany = vi.fn(async (args: { where: { twOrgId: string }; take: number }) => {
    const ctx = getTwOrgContext();
    const scopedOrg = ctx?.kind === "org" ? ctx.orgId : null;
    calls.push({ scopedOrg });
    // RLS: invisible unless the transaction/scope names the owning org.
    if (scopedOrg !== ORG) return [];
    return Array.from({ length: Math.min(ownedRows, args.take) }, (_, i) => ({ id: i + 1 }));
  });
  return { findMany, calls };
}

function run(
  ownedRows: number,
  wire: "scoped" | "unscoped" | "wrong-org" = "scoped"
) {
  const db = makeRlsDb(ownedRows);
  const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }) as Response);
  // "scoped" is the production wiring in RegularBookingService.ts after #472.
  const bookingFindMany =
    wire === "scoped"
      ? (args: Parameters<typeof db.findMany>[0] & { select: { id: true } }) =>
          runWithTwOrg(ORG, async () => await db.findMany(args))
      : wire === "wrong-org"
        ? (args: Parameters<typeof db.findMany>[0] & { select: { id: true } }) =>
            runWithTwOrg(OTHER_ORG, async () => await db.findMany(args))
        : // pre-#472 wiring: bare findMany
          (args: Parameters<typeof db.findMany>[0] & { select: { id: true } }) => db.findMany(args);
  const promise = captureFirstBookingReceived({
    twOrgId: ORG,
    organizerUuid: "user-uuid-1",
    organizerLocale: "ar",
    isDryRun: false,
    isReschedule: false,
    bookingFindMany,
    env,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return { db, fetchImpl, promise };
}

describe("captureFirstBookingReceived: RLS-scoped first-booking count", () => {
  it("0 bookings: no activation event, and the count ran inside the org scope", async () => {
    const { db, fetchImpl, promise } = run(0);
    expect(await promise).toBe(false);
    expect(db.calls).toEqual([{ scopedOrg: ORG }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("exactly 1 booking: exactly one activation event, count ran inside the org scope", async () => {
    const { db, fetchImpl, promise } = run(1);
    expect(await promise).toBe(true);
    expect(db.calls).toEqual([{ scopedOrg: ORG }]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, { body: string }];
    const body = JSON.parse(init.body);
    expect(body.event).toBe("activation");
    expect(body.properties).toMatchObject({
      activation_event: "first_booking_received",
      $insert_id: `activation:timeway:${ORG}`,
    });
  });

  it("2 bookings: no activation event, count ran inside the org scope", async () => {
    const { db, fetchImpl, promise } = run(2);
    expect(await promise).toBe(false);
    expect(db.calls).toEqual([{ scopedOrg: ORG }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("negative control: an unscoped findMany (pre-#472) sees 0 rows, so the first booking never activates", async () => {
    const { db, fetchImpl, promise } = run(1, "unscoped");
    expect(await promise).toBe(false);
    expect(db.calls).toEqual([{ scopedOrg: null }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("negative control: a scope for a different org sees 0 rows", async () => {
    const { db, fetchImpl, promise } = run(1, "wrong-org");
    expect(await promise).toBe(false);
    expect(db.calls).toEqual([{ scopedOrg: OTHER_ORG }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("RegularBookingService wires the first-booking count through runWithTwOrg", () => {
  // Guards the call site itself: pre-#472 this was `deps.prismaClient.booking.findMany(args)` with no scope.
  const src = readFileSync(
    resolve(__dirname, "../../features/bookings/lib/service/RegularBookingService.ts"),
    "utf8"
  );
  const start = src.indexOf("captureFirstBookingReceived({");
  const call = src.slice(start, src.indexOf("});", start));

  it("passes a bookingFindMany that runs inside runWithTwOrg with the inserted booking's org", () => {
    expect(start).toBeGreaterThan(-1);
    expect(call).toMatch(
      /bookingFindMany:\s*\(args\)\s*=>\s*runWithTwOrg\(\s*booking\.twOrgId as string,[\s\S]*booking\.findMany\(args\)/
    );
  });

  it("does not use a bare prismaClient.booking.findMany as bookingFindMany", () => {
    expect(call).not.toMatch(/bookingFindMany:\s*\(args\)\s*=>\s*deps\.prismaClient\.booking\.findMany\(args\)/);
  });
});
