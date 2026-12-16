"use server";

import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import {
  applyPhoneRequired,
  applyWaMetadata,
  parseSenderChoice,
  parseWindows,
  type WaEventSettings,
} from "@calcom/features/tw-whatsapp/settings";
import { whatsaffConfigFromEnv } from "@calcom/features/tw-whatsapp/sender";
import { setOrgSender } from "@calcom/features/tw-whatsapp/senderResolver";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { translateTwErrorServer } from "@lib/tw-error-i18n.server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";

export type WorkflowActionResult = { ok: true } | { ok: false; error: string };

/** Org id, user id come from the signed session only (CC-13); the role is read from the membership row. */
async function scope() {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const orgId = session?.user?.twOrgId;
  const userId = session?.user?.id;
  if (!orgId || !userId) return null;
  const member = await withTwOrg(prisma, orgId, (tx) =>
    tx.organizationMember.findFirst({ where: { orgId, userId }, select: { role: true } })
  );
  if (!member) return null;
  return { orgId, userId, isAdmin: member.role === "owner" || member.role === "admin" };
}

export async function saveEventWhatsappSettingsAction(
  eventTypeId: number,
  input: WaEventSettings
): Promise<WorkflowActionResult> {
  const s = await scope();
  if (!s) return { ok: false, error: await translateTwErrorServer("Sign in to change reminder settings") };
  const windows = parseWindows(input?.reminderWindows);
  if (!windows)
    return {
      ok: false,
      error: await translateTwErrorServer(
        "Reminder windows must be whole minutes between 1 and 20160 (up to 5)"
      ),
    };
  if (!Number.isInteger(eventTypeId))
    return { ok: false, error: await translateTwErrorServer("Unknown event type") };
  const next: WaEventSettings = {
    enabled: input.enabled === true,
    confirmation: input.confirmation === true,
    reminderWindows: windows,
    phoneRequired: input.phoneRequired === true,
  };
  try {
    const done = await withTwOrg(prisma, s.orgId, async (tx) => {
      // Admins may edit any event type in the org; members only their own. RLS scopes the org.
      const et = await tx.eventType.findFirst({
        where: { id: eventTypeId, ...(s.isAdmin ? {} : { userId: s.userId }) },
        select: { id: true, metadata: true, bookingFields: true },
      });
      if (!et) return false;
      await tx.eventType.update({
        where: { id: et.id },
        data: {
          metadata: applyWaMetadata(et.metadata, next) as never,
          bookingFields: applyPhoneRequired(et.bookingFields, next.phoneRequired) as never,
        },
      });
      return true;
    });
    if (!done) return { ok: false, error: await translateTwErrorServer("Event type not found") };
    revalidatePath("/workflows");
    return { ok: true };
  } catch (e) {
    console.error("save wa settings failed", e instanceof Error ? e.message : "error");
    return { ok: false, error: await translateTwErrorServer("Something went wrong") };
  }
}

export async function saveOrgSenderAction(input: unknown): Promise<WorkflowActionResult> {
  const s = await scope();
  if (!s) return { ok: false, error: await translateTwErrorServer("Sign in to change the sender") };
  if (!s.isAdmin)
    return {
      ok: false,
      error: await translateTwErrorServer("Only an owner or admin can change the WhatsApp sender"),
    };
  const choice = parseSenderChoice(input);
  if (!choice)
    return {
      ok: false,
      error: await translateTwErrorServer("Choose the shared number or one of your own numbers"),
    };
  const cfg = whatsaffConfigFromEnv();
  if (!cfg && choice.mode === "own")
    return { ok: false, error: await translateTwErrorServer("WhatsApp is not configured") };
  try {
    const r = await setOrgSender(
      prisma as unknown as Parameters<typeof setOrgSender>[0],
      s.orgId,
      choice,
      cfg ?? { apiUrl: "", apiKey: "" }
    );
    if (!r.ok)
      return {
        ok: false,
        error: await translateTwErrorServer("That number is not active on your Whatsaff account"),
      };
    revalidatePath("/workflows");
    return { ok: true };
  } catch (e) {
    console.error("save wa sender failed", e instanceof Error ? e.message : "error");
    return { ok: false, error: await translateTwErrorServer("Something went wrong") };
  }
}
