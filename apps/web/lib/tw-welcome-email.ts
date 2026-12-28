// TW-WELCOME-EMAIL (t_b3573cf4): one welcome email per user, right after email verification succeeds.
import { sendWelcomeEmail } from "@calcom/emails/auth-email-service";
import logger from "@calcom/lib/logger";
import { prisma } from "@calcom/prisma";

import { SEATS_INCLUDED } from "@calcom/features/tw-members/seats";
import { WA_ALLOWANCE } from "@calcom/features/tw-whatsapp/delivery";

import { TIMEWAY_PRICES } from "~/marketing/front-door.generated";

const log = logger.getSubLogger({ prefix: ["[welcome-email]"] });

/**
 * Atomically claims the send (welcomeEmailSentAt IS NULL -> now) so a double-clicked link or a retry sends once.
 * Never throws: a failed welcome mail must not break verification. A failed send releases the claim.
 * The migration backfills every already-verified user, so existing users never reach a NULL here.
 */
export async function sendWelcomeEmailOnce(user: { id: number; name?: string | null; email: string; locale?: string | null }) {
  try {
    const claimed = await prisma.user.updateMany({
      where: { id: user.id, welcomeEmailSentAt: null },
      data: { welcomeEmailSentAt: new Date() },
    });
    if (claimed.count !== 1) return { sent: false as const, reason: "already_sent" as const };
    try {
      await sendWelcomeEmail({
        user: { name: user.name, email: user.email },
        locale: user.locale,
        proPrice: TIMEWAY_PRICES.timeway_pro_monthly,
        proPlan: { waAllowance: WA_ALLOWANCE.pro, seats: SEATS_INCLUDED.pro },
      });
      return { sent: true as const };
    } catch (e) {
      await prisma.user.updateMany({ where: { id: user.id }, data: { welcomeEmailSentAt: null } });
      throw e;
    }
  } catch (e) {
    log.error("welcome email failed", { userId: user.id, error: e instanceof Error ? e.message : String(e) });
    return { sent: false as const, reason: "error" as const };
  }
}
