import { WEBAPP_URL } from "@calcom/lib/constants";

const ONBOARDING_PATH_PREFIXES = ["/onboarding", "/getting-started"];

/**
 * J4-1: the onboarding step the user is on is its URL. Pass that URL as the OAuth `returnTo`
 * so the callback sends them back to the same step. Returns undefined (callers keep the
 * previous default behaviour) when the URL is missing, unparsable, off-origin or not an
 * onboarding page.
 */
export function getOnboardingReturnTo(href?: string | null): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(href);
    if (url.origin !== new URL(WEBAPP_URL).origin) return undefined;
    const isOnboarding = ONBOARDING_PATH_PREFIXES.some(
      (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)
    );
    if (!isOnboarding) return undefined;
    return `${WEBAPP_URL}${url.pathname}${url.search}`;
  } catch {
    return undefined;
  }
}

export function getCurrentOnboardingReturnTo(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return getOnboardingReturnTo(window.location.href);
}
