import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import process from "node:process";
import { z } from "zod";

import { replacePlaceholderAttendeeEmail } from "@calcom/features/tw-whatsapp/attendeeEmail";
import { verifyWebhookSignature } from "@calcom/features/tw-whatsapp/buttons";
import { withTwPlatformJob } from "@calcom/lib/server/tw-org-scope/unattended";
import prisma from "@calcom/prisma";

// t_5ba9ae30: receiver for SalesOS `TimewayProvider.updateAttendeeEmail`
// (salesos packages/connectors/src/booking/timeway-provider.ts): POST JSON { bookingUid, email }, header
// `x-webhook-signature-256: sha256=<hex HMAC-SHA256(raw body, TIMEWAY_SALESOS_SECRET)>`.
// 2xx = the attendee is on the booking and the calendar invite + confirmation email went to it (same path as the
// WhatsApp email reply). Only the placeholder attendee is ever replaced; a repeat delivery is a 200 no-op.

const bodySchema = z.object({
  bookingUid: z.string().min(1).max(128),
  email: z.string().trim().email().max(254),
});

async function postHandler(request: NextRequest) {
  const raw = await request.text();
  if (
    !verifyWebhookSignature(
      raw,
      request.headers.get("x-webhook-signature-256"),
      process.env.TIMEWAY_SALESOS_SECRET
    )
  ) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ message: "Invalid body" }, { status: 400 });

  const outcome = await replacePlaceholderAttendeeEmail(prisma, parsed.data.bookingUid, parsed.data.email);
  if (outcome === "not_found") return NextResponse.json({ message: "Booking not found" }, { status: 404 });
  if (outcome === "not_placeholder") {
    return NextResponse.json({ message: "Booking already has a different attendee email" }, { status: 409 });
  }
  return NextResponse.json({ status: outcome });
}

export const POST = defaultResponderForAppDir(withTwPlatformJob("salesos-booking-attendee", postHandler));
