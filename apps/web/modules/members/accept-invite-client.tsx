"use client";

import { Button } from "@calcom/ui/components/button";
import { acceptInviteAction } from "app/(use-page-wrapper)/(main-nav)/members/actions";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AcceptInviteClient({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-emphasis mb-2 text-xl font-semibold">Join the organization</h1>
      <p className="text-subtle mb-6 text-sm">Accept the invitation to become a member.</p>
      {error && <p className="text-error mb-4 text-sm">{error}</p>}
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const r = await acceptInviteAction(token);
          if (r.ok) {
            // The session JWT keeps the user's own org; the new org is visible after the next sign-in.
            router.push("/members");
            router.refresh();
          } else {
            setError(r.error);
            setBusy(false);
          }
        }}>
        Accept invitation
      </Button>
    </div>
  );
}
