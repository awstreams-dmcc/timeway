import BookingPageLayout from "../BookingPageLayout";

export default async function BookingPageWrapperLayout({ children }: { children: React.ReactNode }) {
  return BookingPageLayout({ children });
}
