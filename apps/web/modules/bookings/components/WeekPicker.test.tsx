import dayjs from "@calcom/dayjs";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { WeekPicker } from "./WeekPicker";

vi.mock("@calcom/lib/hooks/useLocale", () => ({
  useLocale: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

describe("WeekPicker", () => {
  test("the popover calendar carries the month-nav test hooks and they move the month", () => {
    render(<WeekPicker currentWeekStart={dayjs("2027-02-14")} userWeekStart={0} onDateChange={vi.fn()} />);
    expect(screen.queryByTestId("incrementMonth")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /calendar/i }));
    expect(screen.getByTestId("incrementMonth")).toBeInTheDocument();
    expect(screen.getByTestId("decrementMonth")).toBeInTheDocument();
    expect(screen.getByTestId("selected-month-label")).toHaveTextContent(/February 2027/);
    fireEvent.click(screen.getByTestId("incrementMonth"));
    expect(screen.getByTestId("selected-month-label")).toHaveTextContent(/March 2027/);
  });
});
