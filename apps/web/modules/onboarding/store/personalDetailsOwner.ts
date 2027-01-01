import type { PersonalDetails } from "./onboarding-store";

const EMPTY: PersonalDetails = { name: "", username: "", timezone: "", bio: "", avatar: null };

/**
 * The onboarding store is persisted per BROWSER (IndexedDB), not per user. Details typed by a previous account
 * (or persisted before ownerEmail existed) must never prefill or be saved for the current one.
 */
export function ownPersonalDetails(stored: PersonalDetails, email: string): PersonalDetails {
  const owner = stored.ownerEmail?.trim().toLowerCase();
  return owner && owner === email.trim().toLowerCase() ? stored : EMPTY;
}
