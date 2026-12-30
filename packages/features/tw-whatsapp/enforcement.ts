import { allowanceFor, periodOf } from "./delivery";

/**
 * WA-METER-c: send-time enforcement. Before each WhatsApp reminder the cron asks `decideSend` where the message goes.
 * Rules (Pro 300 / Team 1,500 delivered per month; hard cap 3x allowance = 900 / 4,500):
 *   - no allowance for the plan, or usage unknown   -> WhatsApp (unchanged behaviour, never guess a block)
 *   - used < allowance                              -> WhatsApp
 *   - allowance used up, card on file               -> WhatsApp, overage is billed by the meter push (WA-METER-b)
 *   - allowance used up, no card                    -> email fallback (never a silent drop)
 *   - no card and used >= 3x allowance              -> WhatsApp blocked, email fallback continues, owner is told
 * Card status that cannot be read counts as "no card": we never run up overage we cannot bill.
 */

export const HARD_CAP_MULTIPLIER = 3;

/** TW-TRIAL-WA-CAP (Wasfie 12-29): a trialing org sends at most 30 WhatsApp messages in its 14-day trial, hard stop. */
export const TRIAL_WA_CAP = 30;
export const TRIAL_WINDOW_DAYS = 14;
export const trialWindowStart = (now: Date): Date => new Date(now.getTime() - TRIAL_WINDOW_DAYS * 86_400_000);

/** Trial hard stop: refused (never queued, never billed, never counted) once the trial has used its cap. Unknown usage never blocks. */
export function decideTrialSend(usedInTrial: number | null): SendDecision {
  if (usedInTrial === null || usedInTrial < TRIAL_WA_CAP) return { channel: "whatsapp", reason: "within_trial", notifyOwner: false };
  return { channel: "email", reason: "trial_cap", notifyOwner: true, used: usedInTrial, allowance: TRIAL_WA_CAP };
}

export type SendChannel = "whatsapp" | "email";
export type SendReason = "within_allowance" | "overage_billed" | "no_allowance" | "allowance_no_card" | "hard_cap_no_card" | "within_trial" | "trial_cap";

export type SendDecision = {
  channel: SendChannel;
  reason: SendReason;
  notifyOwner: boolean;
  used?: number;
  allowance?: number;
};

export function hardCapFor(allowance: number): number {
  return allowance * HARD_CAP_MULTIPLIER;
}

export function decideSend(input: { used: number | null; allowance: number | null; hasCard: boolean }): SendDecision {
  const { used, allowance, hasCard } = input;
  if (allowance === null || used === null) return { channel: "whatsapp", reason: "no_allowance", notifyOwner: false };
  if (used < allowance) return { channel: "whatsapp", reason: "within_allowance", notifyOwner: false };
  if (hasCard) return { channel: "whatsapp", reason: "overage_billed", notifyOwner: false };
  if (used >= hardCapFor(allowance)) return { channel: "email", reason: "hard_cap_no_card", notifyOwner: true, used, allowance };
  return { channel: "email", reason: "allowance_no_card", notifyOwner: false };
}

/** What the cron injects: reads the org's month count, plan allowance and card-on-file, and records redirects. */
export type SendGate = {
  decide: (twOrgId: string | null, now: Date) => Promise<SendDecision>;
  /** Records the redirect; true when an email reminder covers this booking/window (the TW-WF-1 email leg), false when none does. */
  emailFallback: (b: { id: number; twOrgId: string | null }, windowMin: number, d: SendDecision, now: Date) => Promise<boolean>;
  /** Once per org per month when the hard cap blocks WhatsApp. */
  notifyOwner: (twOrgId: string, info: { period: string; used: number; allowance: number; trial?: boolean }) => Promise<void>;
};

export type GateReads = {
  used: (orgId: string, period: string) => Promise<number>;
  externalRef: (orgId: string) => Promise<string | null>;
  planCode: (externalRef: string) => Promise<string | null>;
  /** null = unknown (treated as no card). */
  hasCard: (externalRef: string) => Promise<boolean | null>;
  /** Optional: true while the org's Passport subscription status is TRIALING. */
  isTrialing?: (externalRef: string) => Promise<boolean>;
  /** Optional: delivered WhatsApp units for the org since `since` (the trial window). */
  usedSince?: (orgId: string, since: Date) => Promise<number>;
};

/** One read of count/plan/card per org per run; the decision itself is recomputed with a local count as sends are made. */
export function makeDecider(reads: GateReads): SendGate["decide"] {
  const cache = new Map<string, { used: number; allowance: number | null; hasCard: boolean; trialUsed?: number }>();
  return async (twOrgId, now) => {
    if (!twOrgId) return { channel: "whatsapp", reason: "no_allowance", notifyOwner: false };
    const period = periodOf(now);
    const key = `${twOrgId}:${period}`;
    let s = cache.get(key);
    if (!s) {
      try {
        const ref = await reads.externalRef(twOrgId);
        const allowance = ref ? allowanceFor(await reads.planCode(ref)) : null;
        const used = await reads.used(twOrgId, period);
        const hasCard = ref && allowance !== null ? (await reads.hasCard(ref)) === true : false;
        s = { used, allowance, hasCard };
        if (ref && reads.isTrialing && reads.usedSince && (await reads.isTrialing(ref)))
          s.trialUsed = await reads.usedSince(twOrgId, trialWindowStart(now));
      } catch {
        // A failed read must not drop or block a reminder.
        return { channel: "whatsapp", reason: "no_allowance", notifyOwner: false };
      }
      cache.set(key, s);
    }
    if (s.trialUsed !== undefined) {
      const t = decideTrialSend(s.trialUsed);
      if (t.channel === "whatsapp") s.trialUsed += 1;
      return t;
    }
    const d = decideSend(s);
    // Sends made in this run are not delivered yet; count them so one run cannot overshoot the cap by a whole batch.
    if (d.channel === "whatsapp") s.used += 1;
    return d;
  };
}

/** Email leg of the reminder cron (TW-WF-1) sends the attendee an email for exactly these windows, whatever happens on WhatsApp. */
export const EMAIL_LEG_WINDOWS: readonly number[] = [1440, 60];

export type FallbackStore = {
  /** Inserts a zero-unit marker row (unique message id); false when it already exists. Zero units: never counts against the allowance. */
  mark: (orgId: string, messageId: string, channel: string, period: string, at: Date) => Promise<boolean>;
};

export const fallbackMessageId = (bookingId: number, windowMin: number) => `fb:${bookingId}:${windowMin}`;
/** One trial-cap notice per org (the trial is one 14-day window; the marker row is unique per message id). */
export const trialCapNoticeMessageId = (orgId: string) => `captrial:${orgId}`;
export const capNoticeMessageId = (orgId: string, period: string) => `cap:${orgId}:${period}`;

/**
 * Builds the gate for the cron. The email itself is the existing TW-WF-1 email leg (same run, same booking, windows 1440/60),
 * so the fallback records the redirect and reports whether that leg covers the window; a window it does not cover is
 * reported as a failure rather than dropped silently.
 */
export function makeGate(reads: GateReads, store: FallbackStore): SendGate {
  return {
    decide: makeDecider(reads),
    emailFallback: async (b, windowMin, d, now) => {
      if (b.twOrgId)
        await store
          .mark(b.twOrgId, fallbackMessageId(b.id, windowMin), `email_fallback:${d.reason}`, periodOf(now), now)
          .catch(() => false);
      return EMAIL_LEG_WINDOWS.includes(windowMin);
    },
    notifyOwner: async (orgId, info) => {
      const fresh = await store
        .mark(
          orgId,
          info.trial ? trialCapNoticeMessageId(orgId) : capNoticeMessageId(orgId, info.period),
          info.trial ? "owner_notice:trial_cap" : "owner_notice:hard_cap",
          info.period,
          new Date()
        )
        .catch(() => false);
      if (fresh)
        console.warn(
          `tw-wa-cap owner_notice ${JSON.stringify({ orgId, period: info.period, used: info.used, allowance: info.allowance, trial: Boolean(info.trial) })}`
        );
    },
  };
}

/** Passport card-on-file read (GET /v1/orgs/:orgId/payment-method -> { has_payment_method }, passport#210 b3249e03). Any failure is "unknown" = no card. */
export async function fetchHasCard(
  cfg: { baseUrl: string; serviceKey: string; fetchImpl?: typeof fetch } | null,
  orgRef: string
): Promise<boolean | null> {
  if (!cfg) return null;
  try {
    const res = await (cfg.fetchImpl ?? fetch)(new URL(`/v1/orgs/${encodeURIComponent(orgRef)}/payment-method`, cfg.baseUrl), {
      headers: { authorization: `Bearer ${cfg.serviceKey}` },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { has_payment_method?: unknown };
    return typeof j.has_payment_method === "boolean" ? j.has_payment_method : null;
  } catch {
    return null;
  }
}
