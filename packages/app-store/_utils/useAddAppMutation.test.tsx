import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/onboarding/personal/calendar" }));
vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.timeway.co" }));

import useAddAppMutation from "./useAddAppMutation";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useAddAppMutation returnTo (J4-1)", () => {
  beforeEach(() => vi.stubGlobal("open", vi.fn()));
  afterEach(() => vi.unstubAllGlobals());

  it("sends the onboarding step as state.returnTo on the add request, so the callback restores it", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ url: "https://accounts.google.com/o/oauth2/auth", newTab: true }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const returnTo = "https://app.timeway.co/onboarding/personal/calendar";
    const { result } = renderHook(() => useAddAppMutation(null, { returnTo }), { wrapper });
    result.current.mutate({ type: "google_calendar" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = new URL(`https://x${fetchMock.mock.calls[0][0]}`);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/integrations/google_calendar/add");
    expect(JSON.parse(url.searchParams.get("state") as string).returnTo).toBe(returnTo);
  });

  it("omits returnTo when there is no saved step (previous default behaviour)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({ url: "https://accounts.google.com/o/oauth2/auth", newTab: true }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useAddAppMutation(null, {}), { wrapper });
    result.current.mutate({ type: "google_calendar" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = new URL(`https://x${fetchMock.mock.calls[0][0]}`);
    expect(JSON.parse(url.searchParams.get("state") as string).returnTo).toBeUndefined();
  });
});
