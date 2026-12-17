"use client";

import { useState } from "react";
import { postForUrl } from "./billing-actions";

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
  confirmFree: string;
  confirmPaid: string;
  confirm: string;
  back: string;
  error: string;
};

/** Where a confirmed choice goes. Free cancels (t_5684a208); a paid plan with no live subscription goes through Checkout. */
export function routeFor(target: Target, hasPaidSubscription: boolean): string {
  if (target === "free") return "/api/tw-billing/downgrade";
  return hasPaidSubscription ? "/api/tw-billing/change-plan" : "/api/tw-billing/checkout";
}

/** Change plan: upgrade, downgrade to Free, interval switch. Every change needs a confirmation step; amounts are Passport's, never shown here. */
export function ChangePlan({
  currentPlan,
  hasPaidSubscription,
  labels,
}: {
  currentPlan: string | null;
  hasPaidSubscription: boolean;
  labels: ChangePlanLabels;
}) {
  const [target, setTarget] = useState<Target>("pro");
  const [interval, setIntervalValue] = useState<Interval>("month");
  const [step, setStep] = useState<"choose" | "confirm" | "busy" | "error">("choose");
  const isFree = (currentPlan ?? "free").toLowerCase() === "free";
  const targets: Target[] = ["pro", "team", ...(isFree ? [] : (["free"] as Target[]))];
  const planName = labels[target];
  const intervalName = interval === "year" ? labels.year : labels.month;

  async function apply() {
    setStep("busy");
    const body = target === "free" ? undefined : { planCode: target, interval };
    const url = await postForUrl(routeFor(target, hasPaidSubscription), body);
    if (url) window.location.assign(url);
    else setStep("error");
  }

  return (
    <section data-testid="change-plan">
      <h2>{labels.title}</h2>
      {(step === "choose" || step === "error") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStep("confirm");
          }}>
          <label>
            {labels.plan}
            <select
              data-testid="change-plan-target"
              value={target}
              onChange={(e) => setTarget(e.target.value as Target)}>
              {targets.map((p) => (
                <option key={p} value={p}>
                  {labels[p]}
                </option>
              ))}
            </select>
          </label>
          {target !== "free" && (
            <label>
              {labels.interval}
              <select
                data-testid="change-plan-interval"
                value={interval}
                onChange={(e) => setIntervalValue(e.target.value as Interval)}>
                <option value="month">{labels.month}</option>
                <option value="year">{labels.year}</option>
              </select>
            </label>
          )}
          <button
            type="submit"
            data-testid="change-plan-review"
            className="rounded-md border px-3 py-1.5 text-sm">
            {labels.review}
          </button>
          {step === "error" && (
            <p role="alert" data-testid="change-plan-error">
              {labels.error}
            </p>
          )}
        </form>
      )}
      {(step === "confirm" || step === "busy") && (
        <div data-testid="change-plan-confirm" role="alertdialog" aria-label={labels.confirmTitle}>
          <p>{labels.confirmTitle}</p>
          <p data-testid="change-plan-summary">
            {(target === "free" ? labels.confirmFree : labels.confirmPaid)
              .replace("{{plan}}", planName)
              .replace("{{interval}}", intervalName)}
          </p>
          <button
            type="button"
            data-testid="change-plan-confirm-yes"
            disabled={step === "busy"}
            className="rounded-md border px-3 py-1.5 text-sm"
            onClick={apply}>
            {labels.confirm}
          </button>
          <button
            type="button"
            data-testid="change-plan-confirm-back"
            disabled={step === "busy"}
            className="rounded-md border px-3 py-1.5 text-sm"
            onClick={() => setStep("choose")}>
            {labels.back}
          </button>
        </div>
      )}
    </section>
  );
}
