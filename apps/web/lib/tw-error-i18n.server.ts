import { translateTwError } from "@lib/tw-error-i18n";
import { getTranslate } from "app/_utils";

/** Translates a TW screen's server-side message into the request locale (J2). */
export async function translateTwErrorServer(message: string): Promise<string> {
  return translateTwError(await getTranslate(), message);
}
