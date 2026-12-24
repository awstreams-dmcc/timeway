/** @vitest-environment jsdom */

import { computeSeatUsage } from "@calcom/features/tw-members/seats";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MembersClient } from "./members-client";

vi.mock("@calcom/lib/hooks/useLocale", () => ({
  useLocale: () => ({
    t: (k: string, o?: Record<string, unknown>) =>
      o
        ? `${k}|${Object.entries(o)
            .filter(([n]) => n !== "interpolation")
            .map(([n, v]) => `${n}=${v}`)
            .join(",")}`
        : k,
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("app/(use-page-wrapper)/(main-nav)/members/actions", () => ({
  changeMemberRoleAction: vi.fn(),
  removeMemberAction: vi.fn(),
  resendInviteAction: vi.fn(),
  revokeInviteAction: vi.fn(),
}));
vi.mock("~/users/components/UserTable/InviteMemberModal", () => ({ InviteMemberModal: () => null }));
vi.mock("@calcom/ui/components/toast", () => ({ showToast: vi.fn() }));

const base = { canManage: true, myRole: "owner" as const, currentUserId: 1, members: [], invites: [] };

describe("Members page seat summary", () => {
  it("Pro 5 members: '5 of 3 seats', extra seats $8/month, 2 extra = $16, upgrade link", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("pro", 5)} />);
    expect(screen.getByTestId("seats-usage").textContent).toBe("tw_seats_usage|count=5,allowance=3");
    expect(screen.getByTestId("seats-price").textContent).toContain("price=$8");
    expect(screen.getByTestId("seats-extra").textContent).toBe("tw_seats_extra_now|extra=2,total=$16");
    expect(screen.getByTestId("seats-upgrade").getAttribute("href")).toBe("/upgrade");
  });
  it("Team under allowance: $7/month, no extra line, no upgrade prompt", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("team", 4)} />);
    expect(screen.getByTestId("seats-price").textContent).toContain("price=$7");
    expect(screen.queryByTestId("seats-extra")).toBeNull();
    expect(screen.queryByTestId("seats-upgrade")).toBeNull();
  });
  it("Free: no extra-seat price, upgrade prompt at the allowance", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("free", 1)} />);
    expect(screen.queryByTestId("seats-price")).toBeNull();
    expect(screen.getByTestId("seats-upgrade")).toBeTruthy();
  });
  it("unmetered org (seats null) shows no summary", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("agency", 9)} />);
    expect(screen.queryByTestId("seats-summary")).toBeNull();
  });
});

describe("TW-J9 seat line (included / used / extra x price)", () => {
  it("Pro 5 members: 3 included, 5 used, 2 extra x $8", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("pro", 5)} />);
    expect(screen.getByTestId("seat-line").textContent).toBe(
      "tw_seat_line|included=3,used=5,extra=2,price=$8"
    );
  });
  it("Free: flat line without price", () => {
    render(<MembersClient {...base} seats={computeSeatUsage("free", 1)} />);
    expect(screen.getByTestId("seat-line").textContent).toBe("tw_seat_line_flat|included=1,used=1");
  });
});
