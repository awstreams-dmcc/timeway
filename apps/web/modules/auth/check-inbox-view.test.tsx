import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/hooks/useLocale", () => ({
  useLocale: () => ({
    t: (k: string, o?: { email?: string }) => (o?.email ? `${k}:${o.email}` : k),
  }),
}));

import CheckInboxView from "./check-inbox-view";

describe("CheckInboxView (J9)", () => {
  it("tells the new user which address got the verification email", () => {
    render(<CheckInboxView email="new@example.com" />);
    expect(screen.getByTestId("check-inbox")).toBeTruthy();
    expect(screen.getByText("tw_check_inbox_body:new@example.com")).toBeTruthy();
  });
});
