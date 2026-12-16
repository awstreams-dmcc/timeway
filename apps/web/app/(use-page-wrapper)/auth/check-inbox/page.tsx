import { _generateMetadata } from "app/_utils";

import CheckInboxView from "~/auth/check-inbox-view";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("tw_check_inbox_title"),
    () => "",
    undefined,
    undefined,
    "/auth/check-inbox"
  );

const Page = async ({ searchParams }: { searchParams: Promise<{ email?: string | string[] }> }) => {
  const raw = (await searchParams).email;
  const email = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  return <CheckInboxView email={email} />;
};

export default Page;
