import { getTranslation } from "@calcom/i18n/server";
import { APP_NAME, SUPPORT_MAIL_ADDRESS } from "@calcom/lib/constants";
import { _generateMetadataForStaticPage } from "app/_utils";
import { getRequestLocale } from "app/requestLocale";
import type { Metadata } from "next";
import { privacyContent } from "~/legal/content";
import { LegalDocument } from "~/legal/LegalDocument";

// CM-T6: Timeway Privacy Policy (replaces the upstream cal.com/privacy link).
// Rendered per request so the visitor's locale (cookie / Accept-Language) picks the en or ar text.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const { locale } = await getRequestLocale();
  const ar = locale === "ar";
  return await _generateMetadataForStaticPage(
    ar ? "سياسة الخصوصية" : "Privacy Policy",
    ar
      ? `كيف يجمع ${APP_NAME} البيانات الشخصية ويستخدمها.`
      : `How ${APP_NAME} collects and uses personal data.`,
    undefined,
    undefined,
    "/privacy"
  );
};

export default async function PrivacyPage() {
  const { locale } = await getRequestLocale();
  const t = await getTranslation(locale, "common");
  return (
    <LegalDocument
      content={privacyContent(APP_NAME, SUPPORT_MAIL_ADDRESS, locale)}
      appName={APP_NAME}
      t={t}
      locale={locale}
    />
  );
}
