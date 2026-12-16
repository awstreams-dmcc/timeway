"use client";

import { useState } from "react";
import { showToast } from "@calcom/ui/components/toast";
import { MARKETING_PLANS, type MarketingPlan, TAX_NOTICE } from "~/marketing/plans";
import { postForUrl } from "~/settings/billing/billing-actions";
import Shell from "~/shell/Shell";

type Paid = Exclude<MarketingPlan["id"], "free">;

/** Plan picker for /upgrade (t_0cb590a9). Prices come from plans.ts (price-map.md, tax inclusive); Checkout is Passport's. */
export function UpgradePicker({
  plans = MARKETING_PLANS,
  post = postForUrl,
  go = (url: string) => window.location.assign(url),
}: {
  plans?: MarketingPlan[];
  post?: typeof postForUrl;
  go?: (url: string) => void;
}) {
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState<Paid | null>(null);
  const [error, setError] = useState(false);
  const paid = plans.filter((p) => p.id !== "free");

  const choose = async (planCode: Paid) => {
    setBusy(planCode);
    setError(false);
    const url = await post("/api/tw-billing/checkout", { planCode, interval });
    if (url) go(url);
    else {
      setError(true);
      setBusy(null);
      showToast("We could not start checkout. Only organization owners and admins can change the plan; otherwise try again shortly.", "error");
    }
  };

  return (
    <div className="max-w-(--breakpoint-lg)">
      <div role="group" aria-label="Billing interval" className="mb-4 flex gap-2">
        <button
          type="button"
          data-testid="interval-month"
          aria-pressed={interval === "month"}
          onClick={() => setInterval("month")}>
          Monthly
        </button>
        <button
          type="button"
          data-testid="interval-year"
          aria-pressed={interval === "year"}
          onClick={() => setInterval("year")}>
          Yearly
        </button>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {paid.map((p) => (
          <li key={p.id} data-testid={`plan-${p.id}`} className="rounded-md border p-4">
            <h2 className="font-semibold">{p.name}</h2>
            <p data-testid={`price-${p.id}`}>
              {interval === "month" ? p.monthly : p.yearly} / {interval === "month" ? "month" : "year"}
            </p>
            <p className="text-sm">{p.unit}</p>
            <button
              type="button"
              data-testid={`choose-${p.id}`}
              disabled={busy !== null}
              onClick={() => choose(p.id as Paid)}>
              {p.cta}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">{TAX_NOTICE}</p>
      {error && (
        <p role="alert" data-testid="upgrade-error">
          We could not start checkout. Only organization owners and admins can change the plan; otherwise try
          again shortly.
        </p>
      )}
    </div>
  );
}

export default function UpgradePage() {
  return (
    <Shell>
      <UpgradePicker />
    </Shell>
  );
}
