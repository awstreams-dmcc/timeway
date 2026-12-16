import { APP_NAME } from "@calcom/lib/constants";
import { withTwPlatformJob } from "@calcom/lib/server/tw-org-scope/unattended";
import { getPaymentPageData } from "@lib/payment/getPaymentPageData";
import type { PageProps } from "app/_types";
import { _generateMetadata } from "app/_utils";
import { notFound, redirect } from "next/navigation";
import PaymentPage from "./PaymentPage";

export const generateMetadata = async ({ params }: PageProps) => {
  const props = await getData((await params).uid as string);
  const eventName = props.booking.title;
  return await _generateMetadata(
    (t) => `${t("payment")} | ${eventName} | ${APP_NAME}`,
    () => "",
    undefined,
    undefined,
    `/payment/${(await params).uid}`
  );
};

const getData = async (uid: string) => {
  const result = await withTwPlatformJob("payment-page", () => getPaymentPageData(uid))();
  if (result.kind === "not_found") notFound();
  if (result.kind === "redirect") redirect(result.destination);
  return result.props;
};

const ServerPage = async ({ params }: PageProps) => {
  const props = await getData((await params).uid as string);

  return <PaymentPage {...props} />;
};
export default ServerPage;
