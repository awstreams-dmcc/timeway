// Plan-neutral on purpose: the modal is shown to a user who may just have picked Free, so no "unlimited" claims.
export const WELCOME_FEATURES = [
  "welcome_feature_calendars",
  "welcome_feature_event_types",
  "integrate_with_favorite_apps",
  "accept_payments_via_stripe",
  "welcome_feature_embed",
  "camv_video_rooms",
  "welcome_whatsapp_allowance",
  "welcome_whatsapp_message_definition",
  "welcome_whatsapp_overage",
  "welcome_sms_coming",
] as const;

const UNLIMITED = ["unlimited_calendars", "unlimited_event_types"] as const;

/** Plan limits line for a Free user: the same string as the onboarding plan card (one source of copy). */
export const FREE_PLAN_LIMITS_KEY = "onboarding_plan_free_description";

/**
 * TW-WELCOME: the modal must not promise more than the plan gives. Free (CM.3: 1 seat, 1 booking page)
 * replaces the two "Unlimited" lines with the plan's own limits line; every other plan keeps the list.
 * `selectedPlan` is the onboarding choice recorded on user.metadata (selectPlan.handler).
 */
export function welcomeFeaturesFor(selectedPlan: unknown): string[] {
  if (typeof selectedPlan === "string" && selectedPlan.toLowerCase() === "free") {
    return [
      FREE_PLAN_LIMITS_KEY,
      ...WELCOME_FEATURES.filter((f) => !(UNLIMITED as readonly string[]).includes(f)),
    ];
  }
  return [...WELCOME_FEATURES];
}
