"use client";

import { Button } from "@calcom/ui/components/button";
import type { PlanPreview } from "@lib/tw-billing/passportBilling";
import { useState } from "react";
import { postBilling } from "./billing-actions";
import { formatDate, formatMoney } from "./format";

type Target = "free" | "pro" | "team";
type Interval = "month" | "year";

export type ChangePlanLabels = {
  title: string;
  plan: string;
  interval: string;
  month: string;
  year: string;
  free: string;
  pro: string;
  team: string;
  review: string;
  confirmTitle: string;
  /** Free from a trial: canceled now. */
  confirmFreeTrial: string;
  /** Free from a paid plan: ends {{date}}. */
  confirmFreePaid: string;
  confirmFreeNoDate: string;
  /** No Passport subscription yet: Checkout prices it. */
  confirmNewSub: string;
  confirm: string;
  back: string;
  error: string;
  reviewPlan: string;
  reviewInterval: string;
  reviewPrice: string;
  reviewToday: string;
  reviewRenewal: string;
  reviewFirstCharge: string;
  reviewTrialKept: string;
  reviewLoading: string;
  pricePer: string;
  perMonth: string;
  perYear: string;
  taxNote: string;
  /** TRIALING with a scheduled cancellation: already includes the date. Shown only when set. */
  trialCancelNotice?: string;
};

/** Where a confirmed choice goes. Free cancels (t_5684a208); a paid plan with no live subscription goes through Checkout. */
export function routeFor(target: Target, hasPaidSubscription: boolean): string {
  if (target === "free") return "/api/tw-billing/downgrade";
  return hasPaidSubscription ? "/api/tw-billing/change-plan" : "/api/tw-billing/checkout";
}

const BTN = "me-2";

/**
 * Change plan card: choose, then a Review step, then Confirm. A paid org sees Passport's preview (plan, interval, price,
 * charged today, next renewal); a downgrade to Free names the date access ends. Amounts are Passport's, never computed here.
 */
export function ChangePlan({
  currentPlan,
  hasPaidSubscription,
  trialing = false,
  periodEnd = null,
  trialCancelsAt = null,
  locale = "en",
  labels,
}: {
  currentPlan: string | null;
  hasPaidSubscription: boolean;
  trialing?: boolean;
  /** Unix seconds the paid period ends (the Free downgrade date); null while trialing or unknown. */
  periodEnd?: number | null;
  /** Unix seconds a scheduled cancellation takes effect; the no-charge notice shows only while trialing. */
  trialCancelsAt?: number | null;
  locale?: string;
  labels: ChangePlanLabels;
}) {
  const [target, setTarget] = useState<Target>("pro");
  const [interval, setIntervalValue] = useState<Interval>("month");
  const [step, setStep] = useState<"choose" | "loading" | "confirm" | "busy" | "error">("choose");
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const isFree = (currentPlan ?? "free").toLowerCase() === "free";
  const targets: Target[] = ["pro", "team", ...(isFree ? [] : (["free"] as Target[]))];
  const planName = labels[target];
  const intervalName = interval === "year" ? labels.year : labels.month;

  async function review() {
    setPreview(null);
    if (target !== "free" && hasPaidSubscription) {
      setStep("loading");
      const r = await postBilling("/api/tw-billing/preview", { planCode: target, interval });
      const pv = r.data?.preview as PlanPreview | undefined;
      if (!pv) {
        setStep("error");
        return;
      }
      setPreview(pv);
    }
    setStep("confirm");
  }

  async function apply() {
    setStep("busy");
    const body = target === "free" ? undefined : { planCode: target, interval };
    const r = await postBilling(routeFor(target, hasPaidSubscription), body);
    if (r.url) window.location.assign(r.url);
    else setStep("error");
  }

  const money = (cents: number | null, currency: string) => formatMoney(cents, currency, locale);
  const freeText = trialing
    ? labels.confirmFreeTrial
    : periodEnd
      ? labels.confirmFreePaid.replace("{{date}}", formatDate(periodEnd, locale) ?? "")
      : labels.confirmFreeNoDate;

  return (
    <section data-testid="change-plan" className="border-subtle rounded-xl border p-4 sm:p-6">
      <h2 className="text-emphasis mb-3 text-base font-semibold">{labels.title}</h2>
      {trialing && trialCancelsAt && labels.trialCancelNotice && (
        <p role="status" className="mb-3 text-sm" data-testid="change-plan-trial-cancel-notice">
          {labels.trialCancelNotice}
        </p>
      )}
      {(step === "choose" || step === "error" || step === "loading") && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void review();
          }}>
          <div className="flex flex-col gap-1">
            <label htmlFor="change-plan-target" className="text-emphasis text-sm font-medium">
              {labels.plan}
            </label>
            <select
              id="change-plan-target"
              data-testid="change-plan-target"
              className="border-default bg-default text-emphasis rounded-md border px-3 py-2 text-sm"
              value={target}
              onChange={(e) => setTarget(e.target.value as Target)}>
              {targets.map((p) => (
                <option key={p} value={p}>
                  {labels[p]}
                </option>
              ))}
            </select>
          </div>
          {target !== "free" && (
            <div className="flex flex-col gap-1">
              <label htmlFor="change-plan-interval" className="text-emphasis text-sm font-medium">
                {labels.interval}
              </label>
              <select
                id="change-plan-interval"
                data-testid="change-plan-interval"
                className="border-default bg-default text-emphasis rounded-md border px-3 py-2 text-sm"
                value={interval}
                onChange={(e) => setIntervalValue(e.target.value as Interval)}>
                <option value="month">{labels.month}</option>
                <option value="year">{labels.year}</option>
              </select>
            </div>
          )}
          <div>
            <Button
              type="submit"
              color="primary"
              data-testid="change-plan-review"
              disabled={step === "loading"}>
              {step === "loading" ? labels.reviewLoading : labels.review}
            </Button>
          </div>
          {step === "error" && (
            <p role="alert" className="text-error text-sm" data-testid="change-plan-error">
              {labels.error}
            </p>
          )}
        </form>
      )}
      {(step === "confirm" || step === "busy") && (
        <div data-testid="change-plan-confirm" role="alertdialog" aria-label={labels.confirmTitle}>
          <p className="text-emphasis mb-2 text-sm font-medium">{labels.confirmTitle}</p>
          {target === "free" ? (
            <p data-testid="change-plan-summary" className="mb-4 text-sm">
              {freeText}
            </p>
          ) : preview ? (
            <dl data-testid="change-plan-summary" className="mb-4 text-sm">
              <ReviewRow id="review-plan" label={labels.reviewPlan} value={labels[target]} />
              <ReviewRow
                id="review-interval"
                label={labels.reviewInterval}
                value={preview.interval === "year" ? labels.year : labels.month}
              />
              <ReviewRow
                id="review-price"
                label={labels.reviewPrice}
                value={
                  money(preview.priceCents, preview.currency) !== null
                    ? labels.pricePer
                        .replace("{{price}}", money(preview.priceCents, preview.currency) ?? "")
                        .replace(
                          "{{interval}}",
                          preview.interval === "year" ? labels.perYear : labels.perMonth
                        )
                    : "-"
                }
              />
              <ReviewRow
                id="review-today"
                label={labels.reviewToday}
                value={money(preview.amountDueNow, preview.currency) ?? "-"}
              />
              <ReviewRow
                id="review-renewal"
                label={preview.trialEnd ? labels.reviewFirstCharge : labels.reviewRenewal}
                value={formatDate(preview.nextRenewalAt, locale) ?? "-"}
              />
              {preview.trialEnd && <p className="text-subtle mt-1 text-xs">{labels.reviewTrialKept}</p>}
              <p className="text-subtle mt-1 text-xs">{labels.taxNote}</p>
            </dl>
          ) : (
            <p data-testid="change-plan-summary" className="mb-4 text-sm">
              {labels.confirmNewSub.replace("{{plan}}", planName).replace("{{interval}}", intervalName)}
            </p>
          )}
          <Button
            type="button"
            color="primary"
            className={BTN}
            data-testid="change-plan-confirm-yes"
            disabled={step === "busy"}
            onClick={apply}>
            {labels.confirm}
          </Button>
          <Button
            type="button"
            color="secondary"
            data-testid="change-plan-confirm-back"
            disabled={step === "busy"}
            onClick={() => setStep("choose")}>
            {labels.back}
          </Button>
        </div>
      )}
    </section>
  );
}

function ReviewRow({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1" data-testid={id}>
      <dt className="text-subtle">{label}</dt>
      <dd className="text-emphasis font-medium">{value}</dd>
    </div>
  );
}
