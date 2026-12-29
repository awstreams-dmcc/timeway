"use client";

import { Button } from "@calcom/ui/components/button";
import { useState } from "react";

export type PostResult = { url: string | null; code: string | null; data: Record<string, unknown> | null };

/** POSTs to a tw-billing route; returns the parsed body and, on failure, the machine code the route surfaced. */
export async function postBilling(
  path: string,
  body?: unknown,
  f: typeof fetch = fetch
): Promise<PostResult> {
  try {
    const res = await f(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const code = typeof data?.code === "string" ? data.code : "none";
      console.error(`[tw-billing] ${path} failed status=${res.status} code=${code}`);
      return { url: null, code, data };
    }
    return { url: typeof data?.url === "string" ? data.url : null, code: null, data };
  } catch {
    console.error(`[tw-billing] ${path} failed status=network`);
    return { url: null, code: "network", data: null };
  }
}

export async function postForUrl(
  path: string,
  body?: unknown,
  f: typeof fetch = fetch
): Promise<string | null> {
  return (await postBilling(path, body, f)).url;
}

/** Opens the Passport-brokered Stripe customer portal (card, invoices). The failure code is shown, never swallowed. */
export function ManagePlanButton({
  labels,
}: {
  labels: { manage: string; error: string; errorCode: string };
}) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [code, setCode] = useState<string | null>(null);
  return (
    <div>
      <Button
        type="button"
        color="secondary"
        data-testid="billing-manage"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const r = await postBilling("/api/tw-billing/portal");
          if (r.url) window.location.assign(r.url);
          else {
            setCode(r.code);
            setState("error");
          }
        }}>
        {labels.manage}
      </Button>
      {state === "error" && (
        <p role="alert" className="text-error mt-2 text-sm" data-testid="billing-action-error">
          {code && code !== "none" ? labels.errorCode.replace("{{code}}", code) : labels.error}
        </p>
      )}
    </div>
  );
}
