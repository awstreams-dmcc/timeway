import process from "node:process";
import { createServerClient } from "../../../vendor/analytics/src/server";
import { toAnalyticsLocale } from "./locale";

type CountBookings = (args: {
  where: { twOrgId: string };
  take: number;
  select: { id: true };
}) => Promise<{ id: number }[]>;

export interface FirstBookingInput {
  twOrgId: string | null;
  organizerUuid: string;
  organizerLocale: string | null | undefined;
  isDryRun: boolean;
  isReschedule: boolean;
  bookingFindMany: CountBookings;
  /** Test seam. */
  env?: { host?: string | null; key?: string | null };
  fetchImpl?: typeof fetch;
}

/**
 * WC-DX-3c-2: `activation` / first_booking_received, once per Timeway org, server-side.
 * No schema change: "first" = the org has exactly one booking row (the one just inserted).
 * `$insert_id` keyed on the org lets PostHog drop a concurrent duplicate. Never throws.
 */
export async function captureFirstBookingReceived(input: FirstBookingInput): Promise<boolean> {
  const out = await captureFirstBookingReceivedWithReason(input);
  // One line per call, never any PII: org id, branch, http status. Lets prod show which branch returned.
  const line = `[activation] first_booking_received ok=${out.ok} reason=${out.reason} org=${input.twOrgId ?? "none"}${
    out.status !== undefined ? ` status=${out.status}` : ""
  }${out.error ? ` error=${out.error}` : ""}`;
  if (out.ok) console.info(line);
  else console.warn(line);
  return out.ok;
}

export type FirstBookingReason =
  | "sent"
  | "no_org"
  | "no_organizer_uuid"
  | "dry_run"
  | "reschedule"
  | "client_disabled"
  | "not_first_booking"
  | "capture_rejected"
  | "threw";

export async function captureFirstBookingReceivedWithReason(
  input: FirstBookingInput
): Promise<{ ok: boolean; reason: FirstBookingReason; status?: number; error?: string }> {
  try {
    const { twOrgId, organizerUuid, isDryRun, isReschedule } = input;
    if (!twOrgId) return { ok: false, reason: "no_org" };
    if (!organizerUuid) return { ok: false, reason: "no_organizer_uuid" };
    if (isDryRun) return { ok: false, reason: "dry_run" };
    if (isReschedule) return { ok: false, reason: "reschedule" };
    const baseFetch = input.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
    let status: number | undefined;
    let fetchError: string | undefined;
    const spy = baseFetch
      ? (async (...args: Parameters<typeof fetch>) => {
          try {
            const res = await baseFetch(...args);
            status = res.status;
            return res;
          } catch (e) {
            fetchError = e instanceof Error ? `${e.name}: ${e.message}` : "unknown";
            throw e;
          }
        }) as typeof fetch
      : undefined;
    const client = createServerClient({
      host: input.env?.host ?? process.env.POSTHOG_INTERNAL_HOST ?? process.env.NEXT_PUBLIC_POSTHOG_HOST,
      key: input.env?.key ?? process.env.NEXT_PUBLIC_POSTHOG_KEY,
      product: "timeway",
      fetchImpl: spy,
    });
    if (!client.enabled) return { ok: false, reason: "client_disabled" };
    const rows = await input.bookingFindMany({ where: { twOrgId }, take: 2, select: { id: true } });
    if (rows.length !== 1) return { ok: false, reason: "not_first_booking" };
    const ok = await client.activation("first_booking_received", {
      distinctId: organizerUuid,
      orgId: twOrgId,
      locale: toAnalyticsLocale(input.organizerLocale),
      country: null,
      properties: { $insert_id: `activation:timeway:${twOrgId}` },
    });
    return ok
      ? { ok, reason: "sent", status }
      : { ok, reason: "capture_rejected", status, error: fetchError };
  } catch (e) {
    return { ok: false, reason: "threw", error: e instanceof Error ? `${e.name}: ${e.message}` : "unknown" };
  }
}
