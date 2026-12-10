import type { GetServerSidePropsContext } from "next";

import prisma from "@calcom/prisma";
import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return runWithTwPlatform("forgot-password-ssr", () => getPropsInPlatformScope(context));
}

async function getPropsInPlatformScope(context: GetServerSidePropsContext) {
  const id = context.params?.id as string;

  let resetPasswordRequest = await prisma.resetPasswordRequest.findFirst({
    where: {
      id,
      expires: {
        gt: new Date(),
      },
    },
    select: {
      email: true,
    },
  });
  try {
    resetPasswordRequest &&
      (await prisma.user.findUniqueOrThrow({ where: { email: resetPasswordRequest.email } }));
  } catch (e) {
    resetPasswordRequest = null;
  }

  return {
    props: {
      isRequestExpired: !resetPasswordRequest,
      requestId: id,
    },
  };
}
