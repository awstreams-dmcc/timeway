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
