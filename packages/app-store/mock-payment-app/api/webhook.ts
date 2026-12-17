import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";

import { handlePaymentSuccess } from "@calcom/app-store/_utils/payments/handlePaymentSuccess";
import { HttpError } from "@calcom/lib/http-error";
import { distributedTracing } from "@calcom/lib/tracing/factory";
import prisma from "@calcom/prisma";

import appConfig from "../config.json";

const bodySchema = z.object({ externalId: z.string().min(1) });

/**
 * Provider callback of the mock gateway (E2E and local dev only). It plays the role of the provider's
 * "payment succeeded" webhook and runs the real handlePaymentSuccess (booking paid + confirmed, receipt emails).
 * Off unless MOCK_PAYMENT_APP_ENABLED=1, so it does not exist in production.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.MOCK_PAYMENT_APP_ENABLED !== "1") return res.status(404).json({ message: "Not found" });
  if (req.method !== "POST") return res.status(405).json({ message: "Method Not Allowed" });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Bad Request" });

  const payment = await prisma.payment.findFirst({
    where: { externalId: parsed.data.externalId, appId: appConfig.slug },
    select: { id: true, bookingId: true, success: true },
  });
  if (!payment?.bookingId) return res.status(404).json({ message: "Payment not found" });
  if (payment.success) return res.status(200).json({ outcome: "already_paid" });

  const traceContext = distributedTracing.createTrace("mock_payment_webhook", {
    meta: { paymentId: payment.id, bookingId: payment.bookingId },
  });
  try {
    await handlePaymentSuccess({
      paymentId: payment.id,
      bookingId: payment.bookingId,
      appSlug: appConfig.slug,
      traceContext,
    });
  } catch (error) {
    // handlePaymentSuccess signals success by throwing HttpError 200.
    if (!(error instanceof HttpError && error.statusCode === 200)) throw error;
  }
  return res.status(200).json({ outcome: "paid" });
}
