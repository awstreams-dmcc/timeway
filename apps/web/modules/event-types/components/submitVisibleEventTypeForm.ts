/**
 * The Save button lives in the page header, outside the form, and used to point at it with
 * `form="event-type-form"`. Streaming SSR leaves a hidden staging copy of the form (same id, inside
 * `<div hidden id="S:n">`, no React handlers) earlier in the document; the browser resolves the id to
 * that first copy, so a click natively submitted a handler-less form (GET, no request, URL reset to
 * ?tabName=setup) and hosts/limits/etc. were never saved. Submit the live, visible form instead.
 */
export function submitVisibleEventTypeForm(doc: Document = document): boolean {
  const forms = Array.from(doc.querySelectorAll<HTMLFormElement>("form#event-type-form"));
  const live = forms.find((f) => !f.closest("[hidden]")) ?? forms[forms.length - 1];
  if (!live) return false;
  live.requestSubmit();
  return true;
}
