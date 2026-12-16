export type ScopedPersonalDetails = {
  name: string;
  username: string;
  timezone: string;
  bio: string;
  avatar: string | null;
  ownerEmail?: string;
};

export const EMPTY_PERSONAL_DETAILS: ScopedPersonalDetails = {
  name: "",
  username: "",
  timezone: "",
  bio: "",
  avatar: null,
};

const norm = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();

/**
 * The onboarding store persists in the browser (IndexedDB), so a draft left by an earlier person on the same
 * device (a QA run, a shared machine) would pre-fill the next person's profile step. A draft only counts when it
 * was saved by the signed-in email; anything else, including legacy drafts with no owner, is empty.
 */
export function personalDetailsFor(
  stored: ScopedPersonalDetails | undefined,
  email: string | null | undefined
): ScopedPersonalDetails {
  if (!stored || !email || !stored.ownerEmail || norm(stored.ownerEmail) !== norm(email)) {
    return { ...EMPTY_PERSONAL_DETAILS };
  }
  return stored;
}
