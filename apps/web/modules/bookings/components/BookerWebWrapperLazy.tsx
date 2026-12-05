"use client";

import type { ComponentType } from "react";
import { useContext, useEffect, useState } from "react";

import { AppRouterI18nContext } from "../../../app/AppRouterI18nProvider";
import { CustomI18nContext, CustomI18nProvider } from "../../../app/CustomI18nProvider";

import type { BookerWebWrapperAtomProps } from "./BookerWebWrapper";
import type { BookerFirstPaintEvent } from "./BookerFirstPaintShell";
import { BookerFirstPaintShell } from "./BookerFirstPaintShell";

type Props = BookerWebWrapperAtomProps & {
  /** Event meta for the server-rendered first paint (pages whose booker fetches the event itself
   * still have it from getServerSideProps). */
  shellEvent?: BookerFirstPaintEvent | null;
  /** Epoch ms of the server render, for the month picker of the first paint. */
  shellNow?: number | null;
  isEmbed?: boolean;
};

type Loaded = ComponentType<BookerWebWrapperAtomProps>;
type BookerBundle = { Booker: Loaded; translations: Record<string, string> | null };

// A plain import() (not next/dynamic) so the chunk is neither preloaded in the HTML nor rendered on
// the server: the server paints BookerFirstPaintShell and the client fetches the booker after
// hydration. Started on first interaction (see below).
let pending: Promise<BookerBundle> | null = null;
// PERF-5b-b round 2: the booker route's HTML carries only the shell strings; the full dictionary is
// fetched here, in parallel with the chunk. A failed dictionary fetch keeps the shell strings.
const loadBooker = (locale: string, needsDictionary: boolean) => {
  if (!pending) {
    const dictionary = needsDictionary
      ? fetch(`/api/booker-i18n?locale=${encodeURIComponent(locale)}`)
          .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : null))
          .catch(() => null)
      : Promise.resolve(null);
    pending = Promise.all([import("./BookerWebWrapperWithTrpc"), dictionary]).then(([m, translations]) => ({
      Booker: m.default,
      translations,
    }));
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

// PERF-5b-b: the booker chunks (booker, dayjs, calendar, ~310 KB) are no longer fetched at module
// evaluation. The server-rendered shell is the LCP element; the chunk is fetched on the first
// interaction (pointer, touch, key, scroll, focus), at once for embeds and deep links (query string),
// or after an idle fallback so automation and slow readers still get the booker.
const IDLE_FALLBACK_MS = 15000;
const INTERACTION_EVENTS = ["pointerdown", "pointermove", "touchstart", "keydown", "wheel", "scroll", "focusin"] as const;

/**
 * WC-TW-6n-4c: public booker entry. First paint (server HTML and the hydration render) is the
 * props-only BookerFirstPaintShell; the tRPC/react-query/superjson booker replaces it once its lazy
 * chunk arrives. Embeds keep painting nothing until the booker is ready, as before.
 */
export const BookerWebWrapperLazy = ({ shellEvent, shellNow, isEmbed, ...props }: Props) => {
  // The event page may override the request locale (CustomI18nProvider); that context wins, as in useLocale.
  const customI18n = useContext(CustomI18nContext);
  const appI18n = useContext(AppRouterI18nContext);
  const i18n = customI18n ?? appI18n;
  const [loaded, setLoaded] = useState<BookerBundle | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let alive = true;
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      cleanup();
      loadBooker(i18n?.locale ?? "en", !!i18n?.partial)
        .then((b) => alive && setLoaded(b))
        .catch((e) => alive && setError(e));
    };
    const timer = window.setTimeout(start, IDLE_FALLBACK_MS);
    const cleanup = () => {
      window.clearTimeout(timer);
      INTERACTION_EVENTS.forEach((ev) => window.removeEventListener(ev, start, true));
    };
    if (isEmbed || window.location.search) start();
    else INTERACTION_EVENTS.forEach((ev) => window.addEventListener(ev, start, { capture: true, passive: true, once: true }));
    return () => {
      alive = false;
      cleanup();
    };
  }, [isEmbed, i18n?.locale, i18n?.partial]);

  // Surface chunk-load failures to BookingPageErrorBoundary instead of a shell that never resolves.
  if (error) throw error;
  if (loaded) {
    const { Booker, translations } = loaded;
    if (translations && i18n) {
      return (
        <CustomI18nProvider translations={translations} locale={i18n.locale} ns={i18n.ns}>
          <Booker {...props} />
        </CustomI18nProvider>
      );
    }
    return <Booker {...props} />;
  }
  const event = shellEvent ?? props.eventData;
  if (isEmbed || !event || props.entity?.considerUnpublished) return null;
  return <BookerFirstPaintShell event={event} now={shellNow} />;
};
