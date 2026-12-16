import { prisma } from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
import type { TrpcSessionUser } from "@calcom/trpc/server/types";
import type { TSelectPlanInputSchema } from "./selectPlan.schema";

export const PRO_TRIAL_DAYS = 14;

type Meta = Record<string, unknown>;

/**
 * Pure: merge the onboarding plan choice into user.metadata. A Pro choice records a 14-day trial
 * once; re-selecting Pro never extends it. Choosing Team keeps an existing trial record; choosing Free clears
 * the trial fields so a Free account shows no trial dates.
 */
export function applyPlanChoice(
  current: unknown,
  plan: TSelectPlanInputSchema["plan"],
  now: Date = new Date()
): Meta {
  const meta: Meta = current && typeof current === "object" && !Array.isArray(current) ? { ...(current as Meta) } : {};
  meta.selectedPlan = plan;
  if (plan === "pro" && !meta.planTrialEndsAt) {
    meta.planTrialStartedAt = now.toISOString();
    meta.planTrialEndsAt = new Date(now.getTime() + PRO_TRIAL_DAYS * 86_400_000).toISOString();
  }
  if (plan === "free") {
    delete meta.planTrialStartedAt;
    delete meta.planTrialEndsAt;
  }
  return meta;
}

type Options = { ctx: { user: NonNullable<TrpcSessionUser> }; input: TSelectPlanInputSchema };

export const selectPlanHandler = async ({ ctx, input }: Options) => {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { metadata: true } });
  const metadata = applyPlanChoice(row.metadata, input.plan) as Prisma.InputJsonObject;
  await prisma.user.update({ where: { id: ctx.user.id }, data: { metadata } });
  return {
    plan: input.plan,
    trialEndsAt: (metadata.planTrialEndsAt as string | undefined) ?? null,
  };
};
