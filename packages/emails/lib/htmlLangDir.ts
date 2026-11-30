/** Locales (primary subtag) written right-to-left. Booking emails only need `ar` today. */
const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur"]);

/** Normalises a locale such as `ar`, `ar-EG`, `pt_BR` to a BCP-47 tag; falls back to `en`. */
export function emailLang(locale?: string | null): string {
  const tag = (locale ?? "").trim().replace(/_/g, "-");
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag) ? tag : "en";
}

export function emailDir(locale?: string | null): "rtl" | "ltr" {
  return RTL_LANGUAGES.has(emailLang(locale).split("-")[0].toLowerCase()) ? "rtl" : "ltr";
}
