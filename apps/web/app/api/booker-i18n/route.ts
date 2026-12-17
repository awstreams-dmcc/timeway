import { loadTranslations } from "@calcom/i18n/server";
import { NextResponse } from "next/server";

// PERF-5b-b round 2 (t_aeb68c9d): the full `common` dictionary for the public booker. The booking
// route's HTML carries only the first-paint shell strings; BookerWebWrapperLazy fetches this once,
// in parallel with the booker chunk. Public, static per locale, so it is cacheable.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const locale = new URL(req.url).searchParams.get("locale") ?? "en";
  const translations = await loadTranslations(locale, "common");
  return NextResponse.json(translations, {
    headers: { "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
