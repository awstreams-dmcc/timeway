import process from "node:process";

export const PASSPORT_SEAT_FLAG = "TW_PASSPORT_SEAT_SYNC_ENABLED" as const;

export function isPassportSeatSyncEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[PASSPORT_SEAT_FLAG] === "true";
}

/** One boot line so a silent "disabled" from enqueueSeatEvent is observable (t_c17b2b3e). Never prints values. */
export function seatSyncBootLine(env: NodeJS.ProcessEnv = process.env): string {
  return `[tw-members:passport-seats] ${PASSPORT_SEAT_FLAG} read as ${
    isPassportSeatSyncEnabled(env) ? "enabled" : "disabled"
  }`;
}
