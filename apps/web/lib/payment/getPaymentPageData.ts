import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";

export type PaymentPageLoaderResult =
  | { kind: "not_found" }
  | { kind: "redirect"; destination: string }
  | { kind: "ok"; props: PaymentPageData };

export type PaymentPageData = {
  payment: {
    id: number;
    success: boolean;
    refunded: boolean;
    amount: number;
    currency: string;
    paymentOption: string | null;
    data: Record<string, unknown>;
    appId: string | null;
  };
  clientSecret: string | null;
  stripeAccount: string | null;
  booking: {
    id: number;
    uid: string;
    title: string;
    startTime: string;
    endTime: string;
    status: string;
    paid: boolean;
    description: string | null;
    location: string | null;
  };
  eventType: {
    id: number;
    title: string;
    length: number;
    price: number;
    currency: string;
    metadata: Record<string, unknown> | null;
    successRedirectUrl: string | null;
    forwardParamsSuccessRedirect: boolean | null;
    recurringEvent: unknown;
  };
  profile: { theme: string | null; hideBranding: boolean };
  user: { name: string | null; username: string | null } | null;
};

type PaymentRow = {
  id: number;
  success: boolean;
  refunded: boolean;
  amount: number;
  currency: string;
  paymentOption: string | null;
  data: Prisma.JsonValue;
  appId: string | null;
  booking: {
    id: number;
    uid: string;
    title: string;
    startTime: Date;
    endTime: Date;
    status: string;
    paid: boolean;
    description: string | null;
    location: string | null;
    userId: number | null;
    user: {
      name: string | null;
      username: string | null;
      theme: string | null;
      hideBranding: boolean;
    } | null;
    eventType: {
      id: number;
      title: string;
      length: number;
      price: number;
      currency: string;
      metadata: Prisma.JsonValue;
      successRedirectUrl: string | null;
      forwardParamsSuccessRedirect: boolean | null;
      recurringEvent: Prisma.JsonValue;
      teamId: number | null;
    } | null;
  } | null;
};

export type PaymentPageDeps = {
  findPayment: (uid: string) => Promise<PaymentRow | null>;
  /** stripe_user_id of the stripe_payment Credential of the booking's owner (user or team). */
  findStripeAccountId: (owner: { userId: number | null; teamId: number | null }) => Promise<string | null>;
};

export const defaultPaymentPageDeps: PaymentPageDeps = {
  findPayment: (uid) =>
    prisma.payment.findUnique({
      where: { uid },
      select: {
        id: true,
        success: true,
        refunded: true,
        amount: true,
        currency: true,
        paymentOption: true,
        data: true,
        appId: true,
        booking: {
          select: {
            id: true,
            uid: true,
            title: true,
            startTime: true,
            endTime: true,
            status: true,
            paid: true,
            description: true,
            location: true,
            userId: true,
            user: { select: { name: true, username: true, theme: true, hideBranding: true } },
            eventType: {
              select: {
                id: true,
                title: true,
                length: true,
                price: true,
                currency: true,
                metadata: true,
                successRedirectUrl: true,
                forwardParamsSuccessRedirect: true,
                recurringEvent: true,
                teamId: true,
              },
            },
          },
        },
      },
    }) as Promise<PaymentRow | null>,
  findStripeAccountId: async ({ userId, teamId }) => {
    const owners: Prisma.CredentialWhereInput[] = [];
    if (teamId) owners.push({ teamId });
    if (userId) owners.push({ userId });
    if (!owners.length) return null;
    // Credential.key is read here, server side only, for stripe_user_id; it never leaves this module.
    const credential = await prisma.credential.findFirst({
      where: { type: "stripe_payment", OR: owners },
      select: { key: true },
    });
    const key = credential?.key;
    if (!key || typeof key !== "object" || Array.isArray(key)) return null;
    const id = (key as Record<string, unknown>).stripe_user_id;
    return typeof id === "string" && id.length > 0 ? id : null;
  },
};

function asRecord(value: Prisma.JsonValue): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function getPaymentPageData(
  uid: string,
  deps: PaymentPageDeps = defaultPaymentPageDeps
): Promise<PaymentPageLoaderResult> {
  const payment = await deps.findPayment(uid);
  if (!payment || !payment.booking || !payment.booking.eventType) return { kind: "not_found" };
  const { booking } = payment;
  const eventType = booking.eventType;
  if (!eventType) return { kind: "not_found" };
  if (payment.success) return { kind: "redirect", destination: `/booking/${booking.uid}` };

  const raw = asRecord(payment.data);
  const isStripe = payment.appId === "stripe";
  let clientSecret: string | null = null;
  let stripeAccount: string | null = null;
  if (isStripe) {
    const secret = raw.client_secret;
    clientSecret = typeof secret === "string" && secret.length > 0 ? secret : null;
    const credentialAccount = await deps.findStripeAccountId({
      userId: booking.userId,
      teamId: eventType.teamId,
    });
    const recorded = typeof raw.stripeAccount === "string" ? raw.stripeAccount : null;
    // A mismatch means the credential was swapped after the intent was created; the secret would not
    // work against that account, so render without a form rather than hand out a wrong account id.
    stripeAccount =
      credentialAccount && (!recorded || recorded === credentialAccount) ? credentialAccount : null;
  }

  return {
    kind: "ok",
    props: {
      payment: {
        id: payment.id,
        success: payment.success,
        refunded: payment.refunded,
        amount: payment.amount,
        currency: payment.currency,
        paymentOption: payment.paymentOption,
        // Stripe data holds the PaymentIntent and client_secret; only clientSecret leaves, separately.
        data: isStripe ? {} : raw,
        appId: payment.appId,
      },
      clientSecret,
      stripeAccount,
      booking: {
        id: booking.id,
        uid: booking.uid,
        title: booking.title,
        startTime: booking.startTime.toISOString(),
        endTime: booking.endTime.toISOString(),
        status: booking.status,
        paid: booking.paid,
        description: booking.description,
        location: booking.location,
      },
      eventType: {
        id: eventType.id,
        title: eventType.title,
        length: eventType.length,
        price: eventType.price,
        currency: eventType.currency,
        metadata: eventType.metadata ? asRecord(eventType.metadata) : null,
        successRedirectUrl: eventType.successRedirectUrl,
        forwardParamsSuccessRedirect: eventType.forwardParamsSuccessRedirect,
        recurringEvent: eventType.recurringEvent,
      },
      profile: { theme: booking.user?.theme ?? null, hideBranding: booking.user?.hideBranding ?? false },
      user: booking.user ? { name: booking.user.name, username: booking.user.username } : null,
    },
  };
}
