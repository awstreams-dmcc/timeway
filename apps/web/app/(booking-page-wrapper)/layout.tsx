import BookingPageLayout from "../BookingPageLayout";

export default function BookingPageWrapperLayout({ children }: { children: React.ReactNode }) {
  return <BookingPageLayout>{children}</BookingPageLayout>;
}
