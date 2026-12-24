/**
 * @vitest-environment jsdom
 */
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ZUpdateInputSchema } from "@calcom/trpc/server/routers/viewer/eventTypes/types";

import { useEventTypeForm } from "./useEventTypeForm";

vi.mock("@calcom/lib/hooks/useLocale", () => ({ useLocale: () => ({ t: (k: string) => k }) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const baseEventType: any = {
  id: 36,
  title: "30 min",
  slug: "30min",
  length: 30,
  locations: [],
  bookingFields: [],
  hosts: [],
  children: [],
  users: [],
  metadata: {},
  periodType: "UNLIMITED",
  hashedLink: [],
  customInputs: [],
};

async function toggleAndSubmit(initial: Record<string, unknown>, next: boolean) {
  const onSubmit = vi.fn();
  const { result } = renderHook(() =>
    useEventTypeForm({ eventType: { ...baseEventType, metadata: initial }, onSubmit })
  );
  act(() => {
    result.current.form.setValue("metadata.twReminder60Min", next, { shouldDirty: true });
  });
  await act(async () => {
    await result.current.form.handleSubmit(result.current.handleSubmit)();
  });
  return onSubmit;
}

describe("event-type Save persists metadata.twReminder60Min (timeway#471 follow-up)", () => {
  it("sends twReminder60Min: true when toggled on", async () => {
    const onSubmit = await toggleAndSubmit({}, true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].metadata?.twReminder60Min).toBe(true);
    const parsed = ZUpdateInputSchema.safeParse(onSubmit.mock.calls[0][0]);
    expect(parsed.success, JSON.stringify(parsed.success ? null : parsed.error.issues)).toBe(true);
    expect(parsed.success && parsed.data.metadata?.twReminder60Min).toBe(true);
  });
  it("sends twReminder60Min: false when toggled off", async () => {
    const onSubmit = await toggleAndSubmit({ twReminder60Min: true }, false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].metadata?.twReminder60Min).toBe(false);
  });
});
