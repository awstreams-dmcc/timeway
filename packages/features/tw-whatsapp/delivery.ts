/**
 * WA-METER-b: per-org, per-month counter of DELIVERED messages (Meta "delivered" status only).
 * Source: Whatsaff's status event for a send tagged `tw:<bookingUid>` (biz_opaque_callback_data, see
 * buildReminderSend). Idempotent per message id (unique row), so a re-delivered webhook never counts twice.
 * Pure logic here; the route and billing page inject the database and the Passport client.
 */

export type DeliveryChannel = "whatsapp" | "sms";

/** Units one delivered message costs against the allowance. SMS is 3 units but off by default. */
export const CHANNEL_UNITS: Record<DeliveryChannel, number> = { whatsapp: 1, sms: 3 };

/** Monthly delivered-message allowance per Passport plan (PART CM). Plans not listed have no WhatsApp allowance. */
export const WA_ALLOWANCE: Record<string, number> = { pro: 300, team: 1500 };

export function allowanceFor(planCode: string | null | undefined): number | null {
  if (!planCode) return null;
  const c = planCode.toLowerCase();
  // Old entitlements carry "teams" for the Team plan (see passportPlanCode).
  return WA_ALLOWANCE[c === "teams" ? "team" : c] ?? null;
}

/** UTC calendar month, "YYYY-MM". */
export function periodOf(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type DeliveryEvent = {
  messageId: string;
  bookingUid: string;
  channel: DeliveryChannel;
  deliveredAt: Date;
};

/** Accepts only status "delivered" with a `tw:<uid>` tag; anything else is null (acknowledge, ignore). */
export function parseDeliveryEvent(raw: unknown, now: Date = new Date()): DeliveryEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (e.status !== "delivered") return null;
  const messageId = typeof e.messageId === "string" ? e.messageId.trim() : "";
  const tag = typeof e.callbackData === "string" ? e.callbackData : "";
  if (!messageId || messageId.length > 200 || !tag.startsWith("tw:")) return null;
  const bookingUid = tag.slice(3);
  if (!bookingUid || bookingUid.length > 100) return null;
  const channel: DeliveryChannel = e.channel === "sms" ? "sms" : "whatsapp";
  const ts = typeof e.timestamp === "number" ? new Date(e.timestamp * 1000) : null;
  const deliveredAt =
    ts && !Number.isNaN(ts.getTime()) && ts <= new Date(now.getTime() + 86_400_000) ? ts : now;
  return { messageId, bookingUid, channel, deliveredAt };
}

export type DeliveryStore = {
  /** Resolves the org from the booking uid (definer function); null when unknown. */
  resolveOrg: (bookingUid: string) => Promise<string | null>;
  /** Inserts the row inside the org scope; false when the message id was already counted. */
  insert: (row: {
    orgId: string;
    messageId: string;
    channel: DeliveryChannel;
    units: number;
    period: string;
    deliveredAt: Date;
  }) => Promise<boolean>;
  /** Passport org id (Organization.externalRef) and plan code for the overage push; null when unknown. */
  externalRef: (orgId: string) => Promise<string | null>;
  /** Sum of units for the org in the period. */
  used: (orgId: string, period: string) => Promise<number>;
  planCode: (externalRef: string) => Promise<string | null>;
  pushUsage: (orgRef: string, body: UsagePush) => Promise<boolean>;
  smsEnabled?: boolean;
};

export type UsagePush = { period: string; channel: "whatsapp"; units: number; idempotency_key: string };

export type DeliveryOutcome =
  | { counted: true; used: number; overage: number; pushed: boolean }
  | { counted: false; reason: "duplicate" | "org_unresolved" | "sms_off" };

export function overageUnits(used: number, allowance: number | null): number {
  return allowance === null ? 0 : Math.max(0, used - allowance);
}

/** Idempotency key is the cumulative overage itself: the same total is the same request, a higher total is a new one. */
export function usageKey(orgRef: string, period: string, overage: number): string {
  return `tw-wa:${orgRef}:${period}:${overage}`;
}

export async function recordDelivery(ev: DeliveryEvent, store: DeliveryStore): Promise<DeliveryOutcome> {
  if (ev.channel === "sms" && !store.smsEnabled) return { counted: false, reason: "sms_off" };
  const orgId = await store.resolveOrg(ev.bookingUid);
  if (!orgId) return { counted: false, reason: "org_unresolved" };
  const period = periodOf(ev.deliveredAt);
  const fresh = await store.insert({
    orgId,
    messageId: ev.messageId,
    channel: ev.channel,
    units: CHANNEL_UNITS[ev.channel],
    period,
    deliveredAt: ev.deliveredAt,
  });
  if (!fresh) return { counted: false, reason: "duplicate" };
  const used = await store.used(orgId, period);
  const ref = await store.externalRef(orgId);
  const overage = ref ? overageUnits(used, allowanceFor(await store.planCode(ref))) : 0;
  let pushed = false;
  if (ref && overage > 0) {
    pushed = await store
      .pushUsage(ref, {
        period,
        channel: "whatsapp",
        units: overage,
        idempotency_key: usageKey(ref, period, overage),
      })
      .catch(() => false);
  }
  return { counted: true, used, overage, pushed };
}

/**
 * Passport usage client (card WA-METER-a: POST /v1/orgs/:orgId/usage {period, channel, units, idempotency_key}).
 * WA-METER-a is unmerged, so a 404/5xx is a soft failure: the row is kept and the next delivery pushes the new cumulative total.
 */
export async function postUsage(
  cfg: { baseUrl: string; serviceKey: string; fetchImpl?: typeof fetch },
  orgRef: string,
  body: UsagePush
): Promise<boolean> {
  const f = cfg.fetchImpl ?? fetch;
  try {
    const res = await f(new URL(`/v1/orgs/${encodeURIComponent(orgRef)}/usage`, cfg.baseUrl), {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.serviceKey}`,
        "content-type": "application/json",
        "idempotency-key": body.idempotency_key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type UsageMeter = {
  period: string;
  used: number;
  allowance: number | null;
  /** TW-TRIAL-WA-CAP: true while status=trialing; used/allowance are then the trial window and the trial cap. */
  trial?: boolean;
};
