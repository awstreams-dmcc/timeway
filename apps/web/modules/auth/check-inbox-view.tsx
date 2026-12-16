"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Button } from "@calcom/ui/components/button";
import { EmptyScreen } from "@calcom/ui/components/empty-screen";

/** J9: shown right after sign-up when the address still has to be verified (no session exists yet). */
export default function CheckInboxView({ email }: { email: string }) {
  const { t } = useLocale();
  return (
    <div className="h-screen w-full">
      <div className="flex h-full w-full flex-col items-center justify-center">
        <div className="max-w-3xl" data-testid="check-inbox">
          <EmptyScreen
            border
            dashedBorder={false}
            Icon="mail-open"
            headline={t("tw_check_inbox_title")}
            description={t("tw_check_inbox_body", { email })}
            className="bg-default"
            buttonRaw={
              <div className="flex flex-col items-center gap-2">
                <p className="text-subtle text-sm">{t("tw_check_inbox_hint")}</p>
                <Button color="minimal" href="/auth/login">
                  {t("go_back_login")}
                </Button>
              </div>
            }
          />
        </div>
      </div>
    </div>
  );
}
