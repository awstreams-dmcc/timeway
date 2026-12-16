"use client";

import { showToast } from "@calcom/ui/components/toast";
import { useState } from "react";

export async function postForUrl(
  path: string,
  body?: unknown,
  f: typeof fetch = fetch
): Promise<string | null> {
  try {
    const res = await f(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) return null;
    const { url } = (await res.json()) as { url?: string };
    return typeof url === "string" ? url : null;
  } catch {
    return null;
  }
}

/** Opens the Passport-brokered Stripe customer portal: manage the plan, downgrade, update the card. */
export function ManagePlanButton({
  labels,
}: {
  labels: { manage: string; error: string };
}) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  return (
    <div>
      <button
        type="button"
        data-testid="billing-manage"
        disabled={state === "busy"}
        className="rounded-md border px-3 py-1.5 text-sm"
        onClick={async () => {
          setState("busy");
          const url = await postForUrl("/api/tw-billing/portal");
          if (url) window.location.assign(url);
          else {
            setState("error");
            showToast(labels.error, "error");
          }
        }}>
        {labels.manage}
      </button>
      {state === "error" && (
        <p role="alert" data-testid="billing-action-error">
          {labels.error}
        </p>
      )}
    </div>
  );
}
