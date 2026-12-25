import { getPaymentAppData } from "@calcom/app-store/_utils/payments/getPaymentAppData";
import dayjs from "@calcom/dayjs";
import { handlePaymentRefund } from "@calcom/features/bookings/lib/payment/handlePaymentRefund";
import { RefundPolicy } from "@calcom/lib/payment/types";
import prisma from "@calcom/prisma";
import type { Payment, Prisma } from "@calcom/prisma/client";
import { EventTypeMetaDataSchema } from "@calcom/prisma/zod-utils";

export type RefundResult = { amount: number; currency: string; reference: string };

const readRefundResult = (payment: Payment | null | false | undefined): RefundResult | null => {
  if (!payment || !payment.refunded) return null;
  const data = (payment.data ?? {}) as Record<string, unknown>;
  const reference = typeof data.refundId === "string" ? data.refundId : null;
  if (!reference) return null;
  const amount = typeof data.refundAmount === "number" ? data.refundAmount : payment.amount;
  const currency = typeof data.refundCurrency === "string" ? data.refundCurrency : payment.currency;
  return { amount, currency, reference };
};

export const processPaymentRefund = async ({
  booking,
  teamId,
  bypassRefundPolicy = false,
}: {
  booking: {
    startTime: Date;
    endTime: Date;
    payment: Payment[];
    eventType: {
      owner?: {
        id: number;
      } | null;
      metadata?: Prisma.JsonValue;
    } | null;
  };
  teamId?: number | null;
  /** Host-initiated cancellation: refund in full regardless of the attendee refund policy (t_74fc399e). */
  bypassRefundPolicy?: boolean;
}): Promise<RefundResult[]> => {
  const { startTime, eventType, payment } = booking;
  if (!teamId && !eventType?.owner) return [];

  // A paid seated booking creates one Payment per seat on the same bookingId, so refund every
  // successful (not-yet-refunded) payment — not just the first — otherwise the other seats stay charged.
  const successfulPayments = payment.filter((p) => p.success && !p.refunded);
  const [successPayment] = successfulPayments;
  if (!successPayment) return [];

  const eventTypeMetadata = EventTypeMetaDataSchema.parse(eventType?.metadata);
  const appData = getPaymentAppData({
    currency: successPayment.currency,
    metadata: eventTypeMetadata,
    price: successPayment.amount,
  });

  if (!bypassRefundPolicy && (!appData?.refundPolicy || appData.refundPolicy === RefundPolicy.NEVER)) return [];

  const credentialWhereClause: Prisma.CredentialFindManyArgs["where"] = {
    appId: successPayment.appId,
  };
  if (eventType?.owner) {
    credentialWhereClause.userId = eventType.owner.id;
  } else if (teamId) {
    credentialWhereClause.teamId = teamId;
  }

  const paymentAppCredentials = await prisma.credential.findMany({
    where: credentialWhereClause,
    select: {
      key: true,
      appId: true,
      app: {
        select: {
          categories: true,
          dirName: true,
        },
      },
    },
  });

  const paymentAppCredential = paymentAppCredentials.find((credential) => {
    return credential.appId === successPayment.appId;
  });

  if (!paymentAppCredential) return [];

  const { refundPolicy, refundCountCalendarDays, refundDaysCount } = appData ?? {};

  //refundDaysCount would always be present in case DAYS is selected, but adding it in AND jut for type safety
  if (!bypassRefundPolicy && refundPolicy === RefundPolicy.DAYS && refundDaysCount) {
    const refundDeadline =
      refundCountCalendarDays === true
        ? dayjs(startTime).subtract(refundDaysCount, "days")
        : // businessDaysSubtract exists on extended dayjs instance, but ts is messing up
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          //@ts-ignore
          dayjs(startTime).businessDaysSubtract(refundDaysCount);
    if (dayjs().isAfter(refundDeadline)) return [];
  }
  // Attempt every refund independently so one provider failure doesn't leave the remaining seats
  // charged, then surface an aggregate error for the caller to log/report.
  const refundErrors: unknown[] = [];
  const refunds: RefundResult[] = [];
  for (const paymentToRefund of successfulPayments) {
    try {
      const result = readRefundResult(
        (await handlePaymentRefund(paymentToRefund.id, paymentAppCredential)) as Payment | false | null
      );
      if (result) refunds.push(result);
    } catch (error) {
      refundErrors.push(error);
    }
  }

  if (refundErrors.length) {
    throw new Error(
      `Failed to refund ${refundErrors.length} of ${successfulPayments.length} payment(s): ${refundErrors
        .map((error) => (error instanceof Error ? error.message : String(error)))
        .join("; ")}`
    );
  }

  return refunds;
};
