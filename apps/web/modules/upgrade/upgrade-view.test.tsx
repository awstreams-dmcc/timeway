/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { marketingPlans } from "~/marketing/plans";
import { postForUrl } from "~/settings/billing/billing-actions";
import { UpgradePicker } from "./upgrade-view";

const lang = vi.hoisted(() => ({ value: "en" }));
vi.mock("@calcom/lib/hooks/useLocale", () => ({
  useLocale: () => ({ i18n: { language: lang.value }, t: (k: string) => k }),
}));
vi.mock("~/shell/Shell", () => ({ default: ({ children }: { children: unknown }) => children }));

describe("UpgradePicker", () => {
  it("shows price-map prices and starts checkout for the chosen plan + interval", async () => {
    const post = vi.fn(async () => "https://checkout.stripe.test/c/1");
    const go = vi.fn();
    render(<UpgradePicker post={post} go={go} />);
    const pro = marketingPlans("en").find((p) => p.id === "pro");
    expect(screen.getByTestId("price-pro").textContent).toContain(pro?.monthly);
    fireEvent.click(screen.getByTestId("interval-year"));
    expect(screen.getByTestId("price-pro").textContent).toContain(pro?.yearly);
    fireEvent.click(screen.getByTestId("choose-pro"));
    await waitFor(() => expect(go).toHaveBeenCalledWith("https://checkout.stripe.test/c/1"));
    expect(post).toHaveBeenCalledWith("/api/tw-billing/checkout", { planCode: "pro", interval: "year" });
  });
  it("shows an error and does not navigate when checkout fails", async () => {
    const go = vi.fn();
    render(<UpgradePicker post={async () => null} go={go} toast={vi.fn()} />);
    fireEvent.click(screen.getByTestId("choose-team"));
    await waitFor(() => expect(screen.getByTestId("upgrade-error")).toBeTruthy());
    expect(go).not.toHaveBeenCalled();
  });
  it.each([400, 401, 403, 404, 500, 502])(
    "toasts 'Billing unavailable' on a %i from the checkout endpoint (real postForUrl)",
    async (status) => {
      const toast = vi.fn();
      const go = vi.fn();
      const f = vi.fn(async () => new Response(JSON.stringify({ error: "x" }), { status })) as unknown as typeof fetch;
      render(<UpgradePicker post={(path, body) => postForUrl(path, body, f)} go={go} toast={toast} />);
      fireEvent.click(screen.getByTestId("choose-pro"));
      await waitFor(() => expect(toast).toHaveBeenCalledWith("Billing unavailable", "error"));
      expect(go).not.toHaveBeenCalled();
    }
  );
  it("toasts on a network failure and not on success", async () => {
    const toast = vi.fn();
    const failing = vi.fn(async () => {
      throw new Error("net");
    }) as unknown as typeof fetch;
    const { unmount } = render(<UpgradePicker post={(p, b) => postForUrl(p, b, failing)} go={vi.fn()} toast={toast} />);
    fireEvent.click(screen.getByTestId("choose-pro"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Billing unavailable", "error"));
    unmount();
    const ok = vi.fn(async () => new Response(JSON.stringify({ url: "https://checkout.stripe.test/x" }), { status: 200 })) as unknown as typeof fetch;
    const toast2 = vi.fn();
    const go = vi.fn();
    render(<UpgradePicker post={(p, b) => postForUrl(p, b, ok)} go={go} toast={toast2} />);
    fireEvent.click(screen.getByTestId("choose-pro"));
    await waitFor(() => expect(go).toHaveBeenCalledWith("https://checkout.stripe.test/x"));
    expect(toast2).not.toHaveBeenCalled();
  });
  it("Arabic: no English words around the price, amount isolated LTR, prices unchanged (price-map)", () => {
    lang.value = "ar";
    try {
      const { container } = render(<UpgradePicker post={async () => null} go={vi.fn()} />);
      const pro = marketingPlans("ar").find((p) => p.id === "pro");
      const price = screen.getByTestId("price-pro");
      expect(price.textContent).toContain(pro?.monthly);
      expect(price.textContent).toContain("شهرياً");
      expect(price.querySelector("bdi")?.getAttribute("dir")).toBe("ltr");
      expect(container.textContent).not.toMatch(/\b(month|year|Monthly|Yearly|Billing|checkout)\b/);
      expect(container.firstElementChild?.getAttribute("dir")).toBe("rtl");
    } finally {
      lang.value = "en";
    }
  });
});
