"use client";

import { useState } from "react";
import { useLocale } from "@calcom/lib/hooks/useLocale";
import { showToast } from "@calcom/ui/components/toast";

import { ft, toFrontLocale } from "~/marketing/i18n";
import { type MarketingPlan, marketingPlans, taxNotice } from "~/marketing/plans";
import { postForUrl } from "~/settings/billing/billing-actions";
import Shell from "~/shell/Shell";

type Paid = Exclude<MarketingPlan["id"], "free">;

/** Plan picker for /upgrade (t_0cb590a9). Prices come from plans.ts (price-map.md, tax inclusive); Checkout is Passport's. */
export function UpgradePicker({
  plans,
  post = postForUrl,
  go = (url: string) => window.location.assign(url),
  toast = showToast,
}: {
  plans?: MarketingPlan[];
  post?: typeof postForUrl;
  go?: (url: string) => void;
  toast?: (message: string, variant: "error") => void;
}) {
  const {
    i18n: { language },
  } = useLocale();
  const l = toFrontLocale(language);
  const rtl = l === "ar";
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState<Paid | null>(null);
  const [error, setError] = useState(false);
  const paid = (plans ?? marketingPlans(l)).filter((p) => p.id !== "free");

  const choose = async (planCode: Paid) => {
    setBusy(planCode);
    setError(false);
    const url = await post("/api/tw-billing/checkout", { planCode, interval });
    if (url) go(url);
    else {
      // Any non-200 (or network failure) from the checkout endpoint: postForUrl returns null.
      toast(ft(l, "billingUnavailable"), "error");
      setError(true);
      setBusy(null);
    }
  };

  return (
    <div className="max-w-(--breakpoint-lg)" dir={rtl ? "rtl" : "ltr"}>
      <div role="group" aria-label={ft(l, "billingInterval")} className="mb-4 flex gap-2">
        <button
          type="button"
          data-testid="interval-month"
          aria-pressed={interval === "month"}
          onClick={() => setInterval("month")}>
          {ft(l, "monthly")}
        </button>
        <button
          type="button"
          data-testid="interval-year"
          aria-pressed={interval === "year"}
          onClick={() => setInterval("year")}>
          {ft(l, "yearly")}
        </button>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {paid.map((p) => (
          <li key={p.id} data-testid={`plan-${p.id}`} className="rounded-md border p-4">
            <h2 className="font-semibold">{p.name}</h2>
            <p data-testid={`price-${p.id}`}>
              <bdi dir="ltr">{interval === "month" ? p.monthly : p.yearly}</bdi>
              {" / "}
              {ft(l, interval === "month" ? "perMonth" : "perYear")}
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
      <p className="mt-3 text-sm">{taxNotice(l)}</p>
      {error && (
        <p role="alert" data-testid="upgrade-error">
          {ft(l, "checkoutError")}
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
