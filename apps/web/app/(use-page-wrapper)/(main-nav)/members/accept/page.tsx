import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AcceptInviteClient } from "~/members/accept-invite-client";

import { inviteLandingPath } from "@lib/tw-invite";

export const dynamic = "force-dynamic";

const Page = async ({ searchParams }: { searchParams: Promise<{ token?: string }> }) => {
  const token = (await searchParams).token;
  if (!token) return redirect("/members");
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  if (!session?.user?.id) {
    return redirect(await inviteLandingPath(token));
  }
  return <AcceptInviteClient token={token} />;
};

export default Page;
