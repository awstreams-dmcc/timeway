import type { SeatUsage } from "@calcom/features/tw-members/seats";
import type { UsageMeter } from "@calcom/features/tw-whatsapp/delivery";
import { type PlanView, planLabel } from "@lib/tw-billing/entitlement";
import type { CurrentSubscription, InvoiceRow } from "@lib/tw-billing/passportBilling";
import { seatLineText } from "~/members/seat-line";
import { ManagePlanButton } from "./billing-actions";
import { ChangePlan } from "./change-plan";
import { formatDate, formatMoney } from "./format";

type T = (key: string, options?: Record<string, unknown>) => string;

const CARD = "border-subtle rounded-xl border p-4 sm:p-6";

function Row({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm" data-testid={id}>
      <dt className="text-subtle">{label}</dt>
      <dd className="text-emphasis font-medium">
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

/** Owners/admins get the plan card, change-plan card and portal button; members get the plan line and nothing else. */
export default function BillingPlan({
  role,
  plan,
  sub = null,
  invoices = [],
  trialEndsAt,
  meter = null,
  seats = null,
  endsAt = null,
  checkoutReturned = false,
  locale = "en",
  t,
}: {
  role: "admin" | "member";
  plan: PlanView;
  /** Interval, price and next renewal of the live subscription, from Passport's preview contract. */
  sub?: CurrentSubscription | null;
  /** Invoice history read from Passport (amounts minor units, tax inclusive). */
  invoices?: InvoiceRow[];
  /** ISO date of the onboarding Pro trial recorded on the user (t_35c16210); no charge is implied. */
  trialEndsAt?: string | null;
  /** Unix seconds a just-requested downgrade takes effect (returned by Passport, passed through the redirect). */
  endsAt?: number | null;
  /** Delivered WhatsApp messages this month vs the plan allowance (WA-METER-b). */
  meter?: UsageMeter | null;
  /** J9 seat line: included / used / extra x price (Passport plan, accepted members). */
  seats?: SeatUsage | null;
  checkoutReturned?: boolean;
  /** App locale of the request (en, ar): dates and money are formatted in it. */
  locale?: string;
  /** Request-locale translator (J2): the strings are Arabic when the app locale is Arabic. */
  t: T;
}) {
  if (plan.state === "unreachable") {
    return (
      <p role="alert" data-testid="billing-error">
        {t("tw_billing_error")}
      </p>
    );
  }
  const unknownOrg = plan.state === "unknownOrg";
  // An org Passport does not know is on Free with no subscription (t_f24df6c5).
  // An "ok" answer with no plan code and status NONE is the same thing: no subscription, Free (t_5d71e52b).
  const noSub = plan.state === "unknownOrg" || (!plan.planCode && plan.status.toUpperCase() === "NONE");
  const eff = noSub ? { planCode: "free" as string | null, status: "NONE" } : plan;
  const label = planLabel(eff.planCode);
  const plain = { interpolation: { escapeValue: false } };
  const planName = label
    ? t(`tw_plan_${eff.planCode?.toLowerCase()}`, { defaultValue: label, ...plain })
    : null;
  const line = planName ? t("tw_current_plan", { plan: planName, ...plain }) : t("tw_no_active_plan");
  const status = t(`tw_status_${eff.status.toLowerCase()}`, { defaultValue: eff.status });
  if (role === "member") return <p data-testid="billing-plan-line">{line}</p>;
  const nf = new Intl.NumberFormat(locale);

  const hasPaid =
    !!eff.planCode &&
    eff.planCode.toLowerCase() !== "free" &&
    ["ACTIVE", "TRIALING", "PAST_DUE"].includes(eff.status.toUpperCase());
  const trialing = eff.status.toUpperCase() === "TRIALING";
  const price = sub ? formatMoney(sub.priceCents, sub.currency, locale) : null;
  const renewal = sub ? formatDate(sub.nextRenewalAt, locale) : null;
  const trialEnd = sub ? formatDate(sub.trialEnd, locale) : null;
  const endDate = formatDate(endsAt, locale);

  return (
    <section data-testid="billing-admin" className="flex flex-col gap-6">
      <div className={CARD} data-testid="billing-plan-card">
        <h2 className="text-emphasis text-base font-semibold">{t("tw_billing_plan_card")}</h2>
        <p className="text-subtle mb-3 text-sm" data-testid="billing-plan-line">
          {line}
        </p>
        <dl>
          <Row id="billing-status" label={t("tw_billing_status_label")} value={status} />
          {seats && (
            <Row
              id="billing-seats"
              label={t("tw_seats_label")}
              value={
                unknownOrg
                  ? t("tw_seat_line_free_unknown", { used: seats.accepted, ...plain })
                  : seatLineText(seats, t)
              }
            />
          )}
          {sub && (
            <Row
              id="billing-interval"
              label={t("tw_change_plan_interval")}
              value={sub.interval === "year" ? t("tw_interval_year") : t("tw_interval_month")}
            />
          )}
          {price && (
            <Row
              id="billing-price"
              label={t("tw_billing_price")}
              value={t("tw_billing_price_per", {
                price,
                interval: sub?.interval === "year" ? t("tw_per_year") : t("tw_per_month"),
                ...plain,
              })}
            />
          )}
          {trialing && trialEnd && (
            <Row id="billing-trial" label={t("tw_billing_trial_ends")} value={trialEnd} />
          )}
          {renewal && !endDate && !sub?.cancelsAt && (
            <Row
              id="billing-renewal"
              label={trialing ? t("tw_billing_first_charge") : t("tw_billing_next_renewal")}
              value={renewal}
            />
          )}
          {sub?.pendingInterval && (
            <Row
              id="billing-pending-interval"
              label={t("tw_billing_pending_interval")}
              value={t("tw_billing_pending_interval_value", {
                interval:
                  sub.pendingInterval.interval === "year" ? t("tw_interval_year") : t("tw_interval_month"),
                date: formatDate(sub.pendingInterval.effectiveAt, locale),
                ...plain,
              })}
            />
          )}
          {sub?.cancelsAt && !endDate && (
            <Row
              id="billing-pending-cancel"
              label={t("tw_billing_pending_cancel")}
              value={formatDate(sub.cancelsAt, locale) ?? ""}
            />
          )}
          {endDate && <Row id="billing-ends" label={t("tw_billing_access_ends")} value={endDate} />}
          {!trialing && trialEndsAt && (
            <Row id="billing-trial" label={t("tw_billing_trial_ends")} value={trialEndsAt.slice(0, 10)} />
          )}
        </dl>
        {price && <p className="text-subtle mt-2 text-xs">{t("tw_billing_tax_note")}</p>}
        {endDate && (
          <p role="status" className="mt-3 text-sm" data-testid="billing-downgrade-notice">
            {t("tw_billing_downgrade_notice", { date: endDate, ...plain })}
          </p>
        )}
        {trialing && sub?.cancelsAt && !endDate && (
          <p role="status" className="mt-3 text-sm" data-testid="billing-trial-cancel-notice">
            {t("tw_billing_trial_cancel_notice", { date: formatDate(sub.cancelsAt, locale) ?? "", ...plain })}
          </p>
        )}
        {checkoutReturned && (
          <p role="status" className="mt-3 text-sm" data-testid="billing-checkout-return">
            {t("tw_checkout_return")}
          </p>
        )}
        <div className="mt-4">
          {!noSub && (
            <ManagePlanButton
              labels={{
                manage: t("tw_manage_plan"),
                error: t("tw_billing_action_error"),
                errorCode: t("tw_billing_portal_error", { code: "{{code}}", ...plain }),
              }}
            />
          )}
        </div>
      </div>
      {meter && (
        <div className={CARD} data-testid="billing-meter-card">
          <h2 className="text-emphasis text-base font-semibold">{t("tw_meter_title")}</h2>
          <dl>
            <Row
              id="billing-meter-wa"
              label={t("tw_meter_wa_label")}
              value={t(meter.trial ? "tw_meter_used_trial" : "tw_meter_used", {
                used: nf.format(meter.used),
                allowance: nf.format(meter.allowance ?? 0),
                ...plain,
              })}
            />
            <Row id="billing-meter-sms" label={t("tw_meter_sms_label")} value={t("tw_meter_sms_coming")} />
          </dl>
          <p className="text-subtle mt-2 text-xs">{t(meter.trial ? "tw_meter_note_trial" : "tw_meter_note")}</p>
          {meter.trial && meter.allowance !== null && meter.used >= meter.allowance && (
            <p role="status" className="mt-2 text-sm" data-testid="billing-trial-cap-upgrade">
              {t("tw_meter_trial_upgrade")}
            </p>
          )}
        </div>
      )}
      {invoices.length > 0 && (
        <div className={CARD} data-testid="billing-invoices">
          <h2 className="text-emphasis mb-3 text-base font-semibold">{t("tw_billing_invoices")}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-subtle text-start">
                <th className="py-1.5 text-start font-normal">{t("tw_billing_invoice_date")}</th>
                <th className="py-1.5 text-start font-normal">{t("tw_billing_invoice_number")}</th>
                <th className="py-1.5 text-start font-normal">{t("tw_billing_invoice_amount")}</th>
                <th className="py-1.5 text-start font-normal">{t("tw_billing_status_label")}</th>
                <th className="py-1.5 text-start font-normal" />
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const href = inv.hostedInvoiceUrl ?? inv.invoicePdf;
                return (
                  <tr key={inv.id} data-testid="billing-invoice-row">
                    <td className="py-1.5">{formatDate(inv.created, locale)}</td>
                    <td className="py-1.5">{inv.number ?? ""}</td>
                    <td className="py-1.5">
                      {formatMoney(
                        inv.status === "paid" ? inv.amountPaid : inv.amountDue,
                        inv.currency,
                        locale
                      )}
                    </td>
                    <td className="py-1.5">
                      {t(`tw_invoice_status_${inv.status ?? "unknown"}`, { defaultValue: inv.status ?? "" })}
                    </td>
                    <td className="py-1.5">
                      {href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emphasis underline"
                          data-testid="billing-invoice-link">
                          {t("tw_billing_invoice_view")}
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-subtle mt-2 text-xs">{t("tw_billing_tax_note")}</p>
        </div>
      )}
      <ChangePlan
        currentPlan={eff.planCode}
        hasPaidSubscription={hasPaid}
        trialing={trialing}
        periodEnd={!trialing && sub ? sub.nextRenewalAt : null}
        trialCancelsAt={trialing && !endDate ? (sub?.cancelsAt ?? null) : null}
        locale={locale}
        labels={{
          title: t("tw_change_plan"),
          plan: t("tw_change_plan_plan"),
          interval: t("tw_change_plan_interval"),
          month: t("tw_interval_month"),
          year: t("tw_interval_year"),
          free: t("tw_plan_free"),
          pro: t("tw_plan_pro"),
          team: t("tw_plan_team"),
          review: t("tw_change_plan_review"),
          confirmTitle: t("tw_change_plan_confirm_title"),
          confirmFreeTrial: t("tw_change_plan_confirm_free"),
          confirmFreePaid: t("tw_change_plan_confirm_free_paid"),
          confirmFreeNoDate: t("tw_change_plan_confirm_free_nodate"),
          confirmNewSub: t("tw_change_plan_confirm_new"),
          confirm: t("tw_change_plan_confirm"),
          back: t("tw_change_plan_back"),
          error: t("tw_billing_action_error"),
          reviewPlan: t("tw_review_plan"),
          reviewInterval: t("tw_change_plan_interval"),
          reviewPrice: t("tw_billing_price"),
          reviewToday: t("tw_review_charged_today"),
          reviewRenewal: t("tw_billing_next_renewal"),
          reviewFirstCharge: t("tw_billing_first_charge"),
          reviewTrialKept: t("tw_review_trial_kept"),
          reviewLoading: t("tw_review_loading"),
          pricePer: t("tw_billing_price_per"),
          perMonth: t("tw_per_month"),
          perYear: t("tw_per_year"),
          taxNote: t("tw_billing_tax_note"),
          trialCancelNotice:
            trialing && sub?.cancelsAt && !endDate
              ? t("tw_billing_trial_cancel_notice", { date: formatDate(sub.cancelsAt, locale) ?? "", ...plain })
              : undefined,
        }}
      />
    </section>
  );
}
