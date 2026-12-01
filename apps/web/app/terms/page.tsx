import { getTranslation } from "@calcom/i18n/server";
import { APP_NAME, SUPPORT_MAIL_ADDRESS, WEBSITE_URL } from "@calcom/lib/constants";
import { _generateMetadataForStaticPage } from "app/_utils";
import { getRequestLocale } from "app/requestLocale";
import type { Metadata } from "next";
import { termsContent } from "~/legal/content";
import { LegalDocument } from "~/legal/LegalDocument";

// CM-T6: Timeway Terms of Service (replaces the upstream cal.com/terms link).
// Rendered per request so the visitor's locale (cookie / Accept-Language) picks the en or ar text.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const { locale } = await getRequestLocale();
  const ar = locale === "ar";
  return await _generateMetadataForStaticPage(
    ar ? "شروط الخدمة" : "Terms of Service",
    ar ? `شروط استخدام ${APP_NAME}.` : `The terms for using ${APP_NAME}.`,
    undefined,
    undefined,
    "/terms"
  );
};

export default async function TermsPage() {
  const { locale } = await getRequestLocale();
  const t = await getTranslation(locale, "common");
  return (
    <LegalDocument
      content={termsContent(APP_NAME, SUPPORT_MAIL_ADDRESS, WEBSITE_URL, locale)}
      appName={APP_NAME}
      t={t}
      locale={locale}
    />
  );
}
