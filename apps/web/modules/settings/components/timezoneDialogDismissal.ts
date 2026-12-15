export const TIMEZONE_DIALOG_COOKIE = "calcom-timezone-dialog";

type CookieJar = { cookie: string };

// The cookie value is the timezone that was dismissed, so a changed detected timezone re-prompts.
export function hideTimezoneDialogFor(jar: CookieJar, timezone: string, maxAgeSeconds: number) {
  // path=/ is required: without it the cookie is scoped to the current page's directory and the
  // dialog reappears on every other route.
  jar.cookie = `${TIMEZONE_DIALOG_COOKIE}=${encodeURIComponent(
    timezone
  )}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
}

export function isTimezoneDialogDismissed(jar: CookieJar, timezone: string): boolean {
  const entry = jar.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${TIMEZONE_DIALOG_COOKIE}=`));
  if (!entry) return false;
  try {
    return decodeURIComponent(entry.slice(TIMEZONE_DIALOG_COOKIE.length + 1)) === timezone;
  } catch {
    return false;
  }
}
