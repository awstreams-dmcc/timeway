"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import type { FormEvent } from "react";
import { useMemo, useState } from "react";

const stripePromises = new Map<string, Promise<Stripe | null>>();

function getConnectedStripe(publishableKey: string, stripeAccount: string): Promise<Stripe | null> {
  const cacheKey = `${publishableKey}:${stripeAccount}`;
  let promise = stripePromises.get(cacheKey);
  if (!promise) {
    promise = loadStripe(publishableKey, { stripeAccount });
    stripePromises.set(cacheKey, promise);
  }
  return promise;
}

type StripeErrorLike = { type?: string; code?: string; message?: string };

/** Maps a confirmPayment error to a translation key; card errors keep Stripe's localized message. */
export function paymentErrorKey(error: StripeErrorLike): string {
  if (error.code === "payment_intent_authentication_failure") return "payment_authentication_failed";
  if (error.code === "payment_intent_action_required") return "payment_action_required";
  if (error.type === "card_error" || error.type === "validation_error") return "payment_card_declined";
  return "payment_failed_try_again";
}

function CheckoutForm({ bookingUid }: { bookingUid: string }) {
  const { t } = useLocale();
  const stripe = useStripe();
  const elements = useElements();
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setErrorKey(null);
    setDetail(null);
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/booking/${bookingUid}?stripe_status=returned`,
      },
    });
    // On success Stripe redirects away; reaching here means an error or required action.
    if (error) {
      setErrorKey(paymentErrorKey(error));
      setDetail(
        error.type === "card_error" || error.type === "validation_error" ? (error.message ?? null) : null
      );
    }
    setSubmitting(false);
  };

  return (
    <form onSubmit={onSubmit} className="mt-4 text-start" data-testid="stripe-payment-form">
      <PaymentElement />
      {errorKey && (
        <div role="alert" data-testid="stripe-payment-error" className="mt-3 text-error text-sm">
          <p>{t(errorKey)}</p>
          {detail && <p className="mt-1">{detail}</p>}
        </div>
      )}
      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        data-testid="stripe-pay-button"
        className="mt-4 w-full rounded-md bg-brand-default px-4 py-2 font-medium text-brand disabled:opacity-50">
        {submitting ? t("payment_processing") : t("pay_now")}
      </button>
    </form>
  );
}

export function StripePaymentForm(props: {
  clientSecret: string;
  stripeAccount: string;
  publishableKey: string;
  bookingUid: string;
}) {
  const stripePromise = useMemo(() => getConnectedStripe(props.publishableKey, props.stripeAccount), [
    props.publishableKey,
    props.stripeAccount,
  ]);
  return (
    <Elements stripe={stripePromise} options={{ clientSecret: props.clientSecret }}>
      <CheckoutForm bookingUid={props.bookingUid} />
    </Elements>
  );
}
