import { createContext, useContext } from "react";

import { TIMEZONE_COUNTRY } from "./timezone-countries";

/** Country (lowercase ISO alpha-2) of the host, supplied by the booking form from the event's schedule timezone. */
export const HostCountryContext = createContext<string | null>(null);
export const useHostCountry = () => useContext(HostCountryContext);

export const countryFromTimezone = (timeZone?: string | null): string | null =>
  (timeZone && TIMEZONE_COUNTRY[timeZone]) || null;

/**
 * Default phone country: the booker's browser-timezone country, else the host's country,
 * else (last resort only) the IP-derived/"us" fallback.
 */
export const resolveDefaultCountry = ({
  browserTimeZone,
  hostCountry,
  fallback,
}: {
  browserTimeZone?: string | null;
  hostCountry?: string | null;
  fallback?: string | null;
}): string => countryFromTimezone(browserTimeZone) || hostCountry?.toLowerCase() || fallback || "us";

export const getBrowserTimeZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};
