/** Display helpers for the billing screen. Amounts are minor units, tax inclusive, straight from Passport. */

export function formatMoney(cents: number | null, currency: string, locale: string): string | null {
  if (cents === null) return null;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: currency.toUpperCase() }).format(
      cents / 100
    );
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** Unix seconds to a long date in the request locale, UTC so the server and browser agree. */
export function formatDate(unixSeconds: number | null, locale: string): string | null {
  if (unixSeconds === null) return null;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
      new Date(unixSeconds * 1000)
    );
  } catch {
    return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
  }
}
