// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { submitVisibleEventTypeForm } from "./submitVisibleEventTypeForm";

describe("submitVisibleEventTypeForm", () => {
  it("submits the live form, not the hidden SSR staging copy with the same id", () => {
    document.body.innerHTML = `
      <div hidden id="S:2"><form id="event-type-form"></form></div>
      <main><form id="event-type-form"></form></main>`;
    const [stale, live] = Array.from(document.querySelectorAll<HTMLFormElement>("form"));
    stale.requestSubmit = vi.fn();
    live.requestSubmit = vi.fn();
    expect(submitVisibleEventTypeForm()).toBe(true);
    expect(stale.requestSubmit).not.toHaveBeenCalled();
    expect(live.requestSubmit).toHaveBeenCalledTimes(1);
  });
  it("returns false when there is no form", () => {
    document.body.innerHTML = "";
    expect(submitVisibleEventTypeForm()).toBe(false);
  });
});
