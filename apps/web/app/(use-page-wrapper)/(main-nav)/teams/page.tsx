import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { _generateMetadata, getTranslate } from "app/_utils";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { TeamsCTA, TeamsList } from "~/teams/teams-view";
import { ShellMainAppDir } from "../ShellMainAppDir";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("teams"),
    (t) => t("teams"),
    undefined,
    undefined,
    "/teams"
  );

const Page = async () => {
  const t = await getTranslate();
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  if (!session?.user?.id) return redirect("/auth/login");
  return (
    <ShellMainAppDir heading={t("teams")} subtitle={t("teams")} CTA={<TeamsCTA />}>
      <TeamsList />
    </ShellMainAppDir>
  );
};

export default Page;
