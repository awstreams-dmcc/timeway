"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Button } from "@calcom/ui/components/button";
import { acceptInviteAction } from "app/(use-page-wrapper)/(main-nav)/members/actions";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { runAction } from "./safeAction";

export function AcceptInviteClient({ token }: { token: string }) {
  const { t } = useLocale();
  const router = useRouter();
  const { update } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-emphasis mb-2 text-xl font-semibold">{t("tw_join_org_title")}</h1>
      <p className="text-subtle mb-6 text-sm">{t("tw_join_org_subtitle")}</p>
      {error && <p className="text-error mb-4 text-sm">{error}</p>}
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const r = await runAction(() => acceptInviteAction(token), {
            stale: t("tw_app_updated_reload"),
            failed: t("something_went_wrong"),
          });
          if (r.ok) {
            // The session JWT still carries the old twOrgId; re-issue it before leaving this page.
            await update();
            router.push("/event-types");
            router.refresh();
          } else {
            setError(r.error);
            setBusy(false);
          }
        }}>
        {t("tw_accept_invitation")}
      </Button>
    </div>
  );
}
