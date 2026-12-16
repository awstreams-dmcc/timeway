/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MARKETING_PLANS } from "~/marketing/plans";
import { showToast } from "@calcom/ui/components/toast";
import { UpgradePicker } from "./upgrade-view";

vi.mock("@calcom/ui/components/toast", () => ({ showToast: vi.fn() }));
vi.mock("~/shell/Shell", () => ({ default: ({ children }: { children: unknown }) => children }));

describe("UpgradePicker", () => {
  it("shows price-map prices and starts checkout for the chosen plan + interval", async () => {
    const post = vi.fn(async () => "https://checkout.stripe.test/c/1");
    const go = vi.fn();
    render(<UpgradePicker post={post} go={go} />);
    const pro = MARKETING_PLANS.find((p) => p.id === "pro");
    expect(screen.getByTestId("price-pro").textContent).toContain(pro?.monthly);
    fireEvent.click(screen.getByTestId("interval-year"));
    expect(screen.getByTestId("price-pro").textContent).toContain(pro?.yearly);
    fireEvent.click(screen.getByTestId("choose-pro"));
    await waitFor(() => expect(go).toHaveBeenCalledWith("https://checkout.stripe.test/c/1"));
    expect(post).toHaveBeenCalledWith("/api/tw-billing/checkout", { planCode: "pro", interval: "year" });
  });
  it("shows an error and does not navigate when checkout fails", async () => {
    const go = vi.fn();
    render(<UpgradePicker post={async () => null} go={go} />);
    fireEvent.click(screen.getByTestId("choose-team"));
    await waitFor(() => expect(screen.getByTestId("upgrade-error")).toBeTruthy());
    expect(go).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("could not start checkout"), "error");
  });
});
