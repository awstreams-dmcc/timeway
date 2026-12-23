import process from "node:process";
import { verifyWebhookSignature } from "@calcom/features/tw-whatsapp/buttons";
import { parseDeliveryEvent, postUsage, recordDelivery } from "@calcom/features/tw-whatsapp/delivery";
import { resolveTwOrgForBookingUid, withTwPlatformJob } from "@calcom/lib/server/tw-org-scope/unattended";
import prisma from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { fetchPlan, passportConfigFromEnv } from "@lib/tw-billing/entitlement";
import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// WA-METER-b: Whatsaff forwards Meta "delivered" statuses for Timeway-tagged sends (tw:<bookingUid>), signed
// with TW_WA_WEBHOOK_SECRET like the buttons webhook. One row per message id; the month's total feeds the meter.

async function postHandler(request: NextRequest) {
  const raw = await request.text();
  if (
    !verifyWebhookSignature(
      raw,
      request.headers.get("x-webhook-signature-256"),
      process.env.TW_WA_WEBHOOK_SECRET
    )
  ) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }
  const ev = parseDeliveryEvent(event);
  if (!ev) return NextResponse.json({ status: "ignored" });

  const passport = passportConfigFromEnv();
  const outcome = await recordDelivery(ev, {
    smsEnabled: process.env.TW_SMS_METER === "on",
    resolveOrg: (uid) => resolveTwOrgForBookingUid(prisma as never, uid),
    insert: (row) =>
      withTwOrg(prisma, row.orgId, async (tx) => {
        const r = await tx.whatsappDelivery.createMany({ data: [row], skipDuplicates: true });
        return r.count === 1;
      }),
    used: (orgId, period) =>
      withTwOrg(prisma, orgId, async (tx) => {
        const a = await tx.whatsappDelivery.aggregate({ where: { orgId, period }, _sum: { units: true } });
        return a._sum.units ?? 0;
      }),
    externalRef: (orgId) =>
      withTwOrg(prisma, orgId, async (tx) => {
        const o = await tx.organization.findUnique({ where: { id: orgId }, select: { externalRef: true } });
        return o?.externalRef ?? null;
      }),
    planCode: async (ref) => {
      const p = await fetchPlan(ref, passport);
      return p.state === "ok" ? p.planCode : null;
    },
    pushUsage: async (ref, body) => (passport ? postUsage(passport, ref, body) : false),
  });
  return NextResponse.json(
    outcome.counted ? { status: "counted" } : { status: "ignored", reason: outcome.reason }
  );
}

export const POST = defaultResponderForAppDir(withTwPlatformJob("whatsapp-delivery-webhook", postHandler));
