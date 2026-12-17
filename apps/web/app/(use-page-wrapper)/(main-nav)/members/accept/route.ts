import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { inviteLandingPath } from "@lib/tw-invite";
import { cookies, headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Entry point of the emailed invite link. Decided in a route handler so the answer is a real 307 on the first
 * request: a page under the app shell streams first, and the shell's own "no session -> /auth/login" redirect
 * then beat the server redirect to sign-up, so an invitee without an account landed on a login screen and saw
 * nothing happen (J9 follow-up 1, t_58e16c69).
 *   no session  -> sign-up (new person) or sign-in (account exists), invite token carried in the URL
 *   session     -> the accept confirmation page
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const go = (path: string) => NextResponse.redirect(new URL(path, WEBAPP_URL), 307);
  if (!token) return go("/members");
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  if (!session?.user?.id) return go(await inviteLandingPath(token));
  return go(`/members/accept/confirm?token=${encodeURIComponent(token)}`);
}
