import BookingPageLayout from "../BookingPageLayout";

// PERF-5b-b round 2 (t_aeb68c9d): the public booker route (/[user]/[type]). Same providers as the
// (booking-page-wrapper) group, but the server HTML carries only the strings the first-paint shell
// needs; BookerWebWrapperLazy fetches the full dictionary together with the booker chunk.
export default function BookerPageWrapperLayout({ children }: { children: React.ReactNode }) {
  return <BookingPageLayout lean>{children}</BookingPageLayout>;
}
