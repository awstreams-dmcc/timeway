import process from "node:process";

/**
 * Master switch for the Daily (Cal Video) provider.
 * Off unless DAILY_PROVIDER_ENABLED=true is set explicitly; a DAILY_API_KEY alone never turns it on.
 * Keep this file free of imports other than node:process: _metadata.ts loads it at app-store build time.
 */
export const isDailyEnabled = (): boolean => process.env.DAILY_PROVIDER_ENABLED === "true";
