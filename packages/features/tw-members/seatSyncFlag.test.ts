import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isPassportSeatSyncEnabled, seatSyncBootLine } from "./seatSyncFlag";

describe("seat sync flag", () => {
  it("turbo passes the seat env through (else next-server never sees them)", () => {
    const turbo = JSON.parse(readFileSync(join(__dirname, "../../../turbo.json"), "utf8"));
    expect(turbo.globalPassThroughEnv).toContain("TW_PASSPORT_SEAT_SYNC_ENABLED");
    expect(turbo.globalPassThroughEnv).toContain("TW_INTERNAL_SEATS_SECRET");
  });
  it("reads only 'true' as enabled and logs it without values", () => {
    expect(isPassportSeatSyncEnabled({ TW_PASSPORT_SEAT_SYNC_ENABLED: "true" } as never)).toBe(true);
    expect(isPassportSeatSyncEnabled({} as never)).toBe(false);
    expect(seatSyncBootLine({ TW_PASSPORT_SEAT_SYNC_ENABLED: "true" } as never)).toMatch(/read as enabled$/);
    expect(seatSyncBootLine({} as never)).toMatch(/read as disabled$/);
  });
});
