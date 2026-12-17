/**
 * J9: a page loaded before a deploy calls a server action id the new build no longer knows; Next answers 409
 * (UnrecognizedActionError) and the awaiting button would spin forever. Turn any rejection into a result the
 * caller can show, so its busy state always resets.
 */
export const STALE_ACTION_MESSAGE_KEY = "tw_app_updated_reload";

export type SafeActionFailure = { ok: false; error: string };

export function isStaleActionError(e: unknown): boolean {
  const err = e as { name?: string; message?: string } | null;
  return (
    err?.name === "UnrecognizedActionError" ||
    /Failed to find Server Action|UnrecognizedActionError/i.test(err?.message ?? "")
  );
}

export async function runAction<R extends { ok: boolean }>(
  fn: () => Promise<R>,
  messages: { stale: string; failed: string }
): Promise<R | SafeActionFailure> {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, error: isStaleActionError(e) ? messages.stale : messages.failed };
  }
}
