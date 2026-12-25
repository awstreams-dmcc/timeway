import dayjs from "@calcom/dayjs";
import { OnboardingPathService } from "@calcom/features/onboarding/lib/onboarding-path.service";
import { IS_STRIPE_ENABLED, WEBAPP_URL } from "@calcom/lib/constants";
import { prisma } from "@calcom/prisma";
import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";
import { CreationSource, MembershipRole } from "@calcom/prisma/enums";
import { userMetadata } from "@calcom/prisma/zod-utils";
import type { NextApiRequest, NextApiResponse } from "next";
import { joinInvitedOrg } from "@lib/tw-invite";
import { buildVerifiedSignInUrl } from "@calcom/features/auth/lib/verifiedSignInUrl";
import { z } from "zod";
import { sendWelcomeEmailOnce } from "@lib/tw-welcome-email";

const verifySchema = z.object({
  token: z.string(),
  inviteToken: z.string().optional(),
});

const USER_ALREADY_EXISTING_MESSAGE = "A User already exists with this email";

// TODO: To be unit tested
export async function moveUserToMatchingOrg({ email }: { email: string }) {
  const organizationRepository = { findUniqueNonPlatformOrgsByMatchingAutoAcceptEmail: async (_args: { email: string }) => null as { id: number } | null };
  const org = await organizationRepository.findUniqueNonPlatformOrgsByMatchingAutoAcceptEmail({ email });

  if (!org) {
    return;
  }

  ({});
}

// The token is the only credential; the user it names has no org scope yet (sign-up writes them in platform scope),
// so under users RLS the lookup found nothing: "Cannot find a user attached to this token" (J1b-4, 2026-12-10).
export async function handler(req: NextApiRequest, res: NextApiResponse) {
  return runWithTwPlatform("verify-email", () => verifyEmailHandler(req, res));
}

async function verifyEmailHandler(req: NextApiRequest, res: NextApiResponse) {
  const { token, inviteToken } = verifySchema.parse(req.query);

  const foundToken = await prisma.verificationToken.findFirst({
    where: {
      token,
    },
  });

  if (!foundToken) {
    return res.status(401).json({ message: "No token found" });
  }

  if (dayjs(foundToken?.expires).isBefore(dayjs())) {
    return res.status(401).json({ message: "Token expired" });
  }

  // The user is verifying the secondary email
  if (foundToken?.secondaryEmailId) {
    await prisma.secondaryEmail.update({
      where: {
        id: foundToken.secondaryEmailId,
        email: foundToken?.identifier,
      },
      data: {
        emailVerified: new Date(),
      },
    });

    await cleanUpVerificationTokens(foundToken.id);

    return res.redirect(`${WEBAPP_URL}/settings/my-account/profile`);
  }

  const user = await prisma.user.findFirst({
    where: {
      email: foundToken?.identifier,
    },
  });

  if (!user) {
    return res.status(401).json({ message: "Cannot find a user attached to this token" });
  }

  const userMetadataParsed = userMetadata.parse(user.metadata);
  // Attach the new email and verify
  if (userMetadataParsed?.emailChangeWaitingForVerification) {
    // Ensure this email isn't in use
    const existingUser = await prisma.user.findUnique({
      where: { email: userMetadataParsed?.emailChangeWaitingForVerification },
      select: {
        id: true,
      },
    });
    if (existingUser) {
      return res.status(401).json({ message: USER_ALREADY_EXISTING_MESSAGE });
    }

    // Ensure this email isn't being added by another user as secondary email
    const existingSecondaryUser = await prisma.secondaryEmail.findUnique({
      where: {
        email: userMetadataParsed?.emailChangeWaitingForVerification,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (existingSecondaryUser && existingSecondaryUser.userId !== user.id) {
      return res.status(401).json({ message: USER_ALREADY_EXISTING_MESSAGE });
    }

    const oldEmail = user.email;
    const updatedEmail = userMetadataParsed.emailChangeWaitingForVerification;
    delete userMetadataParsed.emailChangeWaitingForVerification;

    // Update and re-verify
    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        email: updatedEmail,
        metadata: userMetadataParsed,
      },
    });

    if (IS_STRIPE_ENABLED && userMetadataParsed.stripeCustomerId) {
        const billingService = { updateCustomer: async (_args: { customerId: string; email: string }) => {} };
        await billingService.updateCustomer({
          customerId: userMetadataParsed.stripeCustomerId,
          email: updatedEmail,
        });
    }

    // The user is trying to update the email to an already existing unverified secondary email of his
    // so we swap the emails and its verified status
    if (existingSecondaryUser?.userId === user.id) {
      await prisma.secondaryEmail.update({
        where: {
          id: existingSecondaryUser.id,
          userId: user.id,
        },
        data: {
          email: oldEmail,
          emailVerified: user.emailVerified,
        },
      });
    }

    await cleanUpVerificationTokens(foundToken.id);

    return res.status(200).json({
      updatedEmail,
    });
  }

  await prisma.user.update({
    where: {
      id: user.id,
    },
    data: {
      emailVerified: new Date(),
    },
  });

  // Welcome email: once per user, after the verification mail has done its job. Never blocks the redirect.
  await sendWelcomeEmailOnce({ id: user.id, name: user.name, email: user.email, locale: user.locale });

  // Org member invite carried through sign-up: join the inviting org with the invited role, then land in it.
  if (inviteToken) {
    const joined = await joinInvitedOrg({ token: inviteToken, userId: user.id, email: user.email });
    await cleanUpVerificationTokens(foundToken.id);
    // Never the plan screen for an invitee: the inviting org's plan applies.
    if (joined) return res.redirect(await signedInRedirect(user.email, `${WEBAPP_URL}/event-types`));
  }

  await moveUserToMatchingOrg({ email: user.email });

  // Self-serve users (J1) keep the onboarding path; only invitees (handled above) skip it.
  // Verified and signed in: lands on the dashboard once onboarding is done, otherwise on getting-started.
  const gettingStartedPath = await OnboardingPathService.getGettingStartedPath();
  return res.redirect(
    await signedInRedirect(user.email, `${WEBAPP_URL}${user.completedOnboarding ? "/event-types" : gettingStartedPath}`)
  );
}

/**
 * J9: the verify link signs the user in (the mailbox is proven) and lands on \`destination\`.
 * Falls back to the plain destination (login wall) only when no auth secret is configured.
 */
async function signedInRedirect(email: string, destination: string) {
  return (await buildVerifiedSignInUrl({ email, callbackUrl: destination })) ?? destination;
}

export async function cleanUpVerificationTokens(id: number) {
  // Delete token from DB after it has been used
  await prisma.verificationToken.delete({
    where: {
      id,
    },
  });
}
