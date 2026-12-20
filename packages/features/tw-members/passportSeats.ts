/**
 * Member add/remove -> Passport seats (t_03f8b280, J8 seats follow-up).
 *
 * Passport's seat surface is `POST /v1/billing/change-plan/seats {organizationId, memberCount}` (product
 * service key, optional Idempotency-Key): the product states how many ACCEPTED members the org has and Passport
 * derives the extra-seat line. So an "add" or "remove" event is delivered as the org's accepted-member count read
 * at send time. That makes every delivery convergent: a replay or a retry after a later change sends the current
 * truth, never a stale +1/-1, so seats cannot be double-created or double-removed.
 *
 * Delivery reuses the Tasker outbox (Task table): one task per (membership id, action), deduplicated by the
 * (referenceUid, type) unique index, retried with exponential backoff (tasksConfig.timewayPassportSeat), and a
 * failing task stays in the Task table with lastError until it lands or exhausts its attempts. Every failed
 * attempt is also logged as an error. Enqueue errors are logged as errors and returned as "error"; they never
 * block the membership change (the membership is the source of truth, Passport follows).
 *
 * Task referenceUid = `<membershipId>:<action>` (action add|remove). The Idempotency-Key sent to Passport (which
 * forwards it to Stripe unchanged) = `<membershipId>:<action>:<memberCount>`: the count is re-read on every attempt,
 * so a retry after the count moved must carry a new key or Stripe rejects the changed quantity. Feature flag TW_PASSPORT_SEAT_SYNC_ENABLED
 * (default off). No backfill: only events after deploy are mirrored.
 */
import process from "node:process";
import logger from "@calcom/lib/logger";
import { safeStringify } from "@calcom/lib/safeStringify";
import prisma from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { z } from "zod";
import { countAcceptedMembers, seatPlanOf } from "./seats";
import { isPassportSeatSyncEnabled, PASSPORT_SEAT_FLAG } from "./seatSyncFlag";

const log = logger.getSubLogger({ prefix: ["tw-members:passport-seats"] });

export const PASSPORT_SEAT_TASK = "timewayPassportSeat" as const;
export { PASSPORT_SEAT_FLAG, isPassportSeatSyncEnabled };
export const PASSPORT_SEAT_MAX_ATTEMPTS = 12;
export const SEATS_PATH = "/v1/billing/change-plan/seats";

export const seatEventSchema = z.object({
  membershipId: z.string().min(1).max(100),
  action: z.enum(["add", "remove"]),
  /** tw_organization.id; the Passport org id (externalRef) is resolved at send time. */
  orgId: z.string().uuid(),
});
export type SeatEvent = z.infer<typeof seatEventSchema>;

export function seatIdempotencyKey(e: Pick<SeatEvent, "membershipId" | "action">): string {
  return `${e.membershipId}:${e.action}`;
}

/** Idempotency-Key for the Passport call: same event + same count replays, a changed count is a new key. */
export function seatRequestKey(e: Pick<SeatEvent, "membershipId" | "action">, memberCount: number): string {
  return `${seatIdempotencyKey(e)}:${memberCount}`;
}

export type SeatEnqueueOutcome = "disabled" | "duplicate" | "enqueued" | "error";

type CreateTask = (payload: SeatEvent, referenceUid: string) => Promise<unknown>;

const defaultCreateTask: CreateTask = async (payload, referenceUid) => {
  const { default: tasker } = await import("@calcom/features/tasker");
  return tasker.create(PASSPORT_SEAT_TASK, payload, {
    referenceUid,
    maxAttempts: PASSPORT_SEAT_MAX_ATTEMPTS,
  });
};

/** Call after the membership change has committed. Never throws. */
export async function enqueueSeatEvent(
  event: SeatEvent,
  deps: { createTask?: CreateTask; env?: NodeJS.ProcessEnv } = {}
): Promise<SeatEnqueueOutcome> {
  if (!isPassportSeatSyncEnabled(deps.env ?? process.env)) return "disabled";
  try {
    const payload = seatEventSchema.parse(event);
    await (deps.createTask ?? defaultCreateTask)(payload, seatIdempotencyKey(payload));
    return "enqueued";
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "P2002") return "duplicate";
    log.error("Passport seat event enqueue failed", safeStringify({ event, error }));
    return "error";
  }
}

export type SeatSendDeps = {
  /** Org facts at send time; null when the org no longer exists. */
  loadOrg: (orgId: string) => Promise<{ externalRef: string | null; accepted: number } | null>;
  /** Plan from the Passport entitlement snapshot (t_c17b2b3e, Gosi option a); null = snapshot unreadable. */
  loadPlan: (externalRef: string) => Promise<string | null | undefined>;
  post: (
    body: { organizationId: string; memberCount: number },
    idempotencyKey: string
  ) => Promise<{ status: number; body: unknown }>;
};

export const defaultSeatSendDeps: SeatSendDeps = {
  loadOrg: (orgId) =>
    withTwOrg(prisma, orgId, async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: orgId },
        select: { externalRef: true },
      });
      return org ? { ...org, accepted: await countAcceptedMembers(tx, orgId) } : null;
    }),
  loadPlan: async (externalRef) => {
    const { fetchPlan, passportConfigFromEnv } = await import("../../../apps/web/lib/tw-billing/entitlement");
    const view = await fetchPlan(externalRef, passportConfigFromEnv());
    return view.state === "ok" ? (view.planCode ?? undefined) : null;
  },
  post: async (body, idempotencyKey) => {
    const base = process.env.PASSPORT_BASE_URL;
    const key = process.env.PASSPORT_TIMEWAY_SERVICE_KEY;
    if (!base || !key) throw new Error("PASSPORT_BASE_URL or PASSPORT_TIMEWAY_SERVICE_KEY is not set");
    const res = await fetch(new URL(SEATS_PATH, base), {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      /* non-JSON body */
    }
    return { status: res.status, body: parsed };
  },
};

export type SeatSendResult = "sent" | "not_linked" | "not_metered" | "org_gone";

/**
 * Task handler. Throwing retries on the tasksConfig backoff (and leaves lastError on the Task row).
 * Skips, with a warn line, only what has no Passport seat to keep in step: an org not linked to a Passport
 * organization, an org on a plan that sells no seats (Free), or a deleted org.
 */
export async function sendSeatEvent(
  rawPayload: string | SeatEvent,
  deps: Partial<SeatSendDeps> = {}
): Promise<SeatSendResult> {
  const d = { ...defaultSeatSendDeps, ...deps };
  const event = seatEventSchema.parse(typeof rawPayload === "string" ? JSON.parse(rawPayload) : rawPayload);
  const key = seatIdempotencyKey(event);
  const org = await d.loadOrg(event.orgId);
  if (!org) {
    log.warn("Seat event for a missing org skipped", safeStringify({ key }));
    return "org_gone";
  }
  if (!org.externalRef) {
    log.warn("Seat event skipped: org not linked to a Passport organization", safeStringify({ key }));
    return "not_linked";
  }
  const planCode = await d.loadPlan(org.externalRef);
  if (planCode === null) throw new Error(`Passport entitlement snapshot unreadable for ${key}`);
  const plan = seatPlanOf(planCode);
  if (plan === "free") {
    log.warn("Seat event skipped: plan sells no seats", safeStringify({ key }));
    return "not_metered";
  }
  const memberCount = Math.max(1, org.accepted);
  try {
    const res = await d.post({ organizationId: org.externalRef, memberCount }, seatRequestKey(event, memberCount));
    if (res.status >= 200 && res.status < 300) {
      log.info("Passport seat sync sent", safeStringify({ key, idempotencyKey: seatRequestKey(event, memberCount), status: res.status, memberCount }));
      return "sent";
    }
    const detail = (typeof res.body === "string" ? res.body : JSON.stringify(res.body ?? null)).slice(0, 300);
    throw new Error(`Passport ${SEATS_PATH} answered ${res.status} for ${key}: ${detail}`);
  } catch (error) {
    log.error("Passport seat sync failed; will retry", safeStringify({ key, error: String(error) }));
    throw error;
  }
}
