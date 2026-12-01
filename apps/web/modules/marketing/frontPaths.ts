import type { FrontLocale } from "./i18n";

/** Arabic front-door paths. The proxy matches exactly these and sets PATHNAME_HEADER to the original path
 * (next.config's beforeFiles rewrite then strips the /ar prefix, so / and /pricing render both locales). */
export const AR_FRONT_PATHS = ["/ar", "/ar/", "/ar/pricing", "/ar/pricing/"] as const;

/** Ahmed 2026-12-01: the /ar prefix forces Arabic on every route, whatever the cookie, session or
 * Accept-Language say. Unprefixed paths return null and keep the visitor's language. */
export const isArPrefixedPath = (pathname: string | null | undefined): boolean =>
  !!pathname && (pathname === "/ar" || pathname.startsWith("/ar/"));

export const pathForcedLocale = (pathname: string | null | undefined): "ar" | null =>
  isArPrefixedPath(pathname) ? "ar" : null;

export const frontLocaleFromPath = (pathname: string | null | undefined): FrontLocale | null =>
  pathname && (AR_FRONT_PATHS as readonly string[]).includes(pathname) ? "ar" : null;
