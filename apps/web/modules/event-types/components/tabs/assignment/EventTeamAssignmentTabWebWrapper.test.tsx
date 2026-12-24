import { render, screen, fireEvent } from "@testing-library/react";
import * as React from "react";
import { FormProvider, useForm } from "react-hook-form";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import EventTeamAssignmentTab from "./EventTeamAssignmentTabWebWrapper";

vi.mock("@calcom/lib/hooks/useLocale", () => ({ useLocale: () => ({ t: (k: string) => k }) }));

type HostRow = { userId: number; isFixed: boolean; priority?: number };
let latest: HostRow[] = [];
function Harness({
  schedulingType,
  initial = [],
}: {
  schedulingType: "COLLECTIVE" | "ROUND_ROBIN";
  initial?: HostRow[];
}) {
  const form = useForm<{ hosts: HostRow[] }>({ defaultValues: { hosts: initial } });
  latest = form.watch("hosts");
  return (
    <FormProvider {...(form as unknown as UseFormReturn<FieldValues>)}>
      <EventTeamAssignmentTab
        // biome-ignore lint/suspicious/noExplicitAny: minimal props
        {...({ teamMembers: [{ id: 7, name: "A", email: "a@x.io" }], eventType: { schedulingType } } as any)}
      />
    </FormProvider>
  );
}

describe("Assignment tab host flag", () => {
  it("round-robin hosts are added non-fixed", () => {
    render(<Harness schedulingType="ROUND_ROBIN" />);
    fireEvent.click(screen.getByLabelText("host-7"));
    expect(latest).toEqual([expect.objectContaining({ userId: 7, isFixed: false })]);
  });
  it("collective hosts are added fixed", () => {
    render(<Harness schedulingType="COLLECTIVE" />);
    fireEvent.click(screen.getByLabelText("host-7"));
    expect(latest).toEqual([expect.objectContaining({ userId: 7, isFixed: true })]);
  });
  it("round-robin host priority can be edited and is written to the form value", () => {
    render(<Harness schedulingType="ROUND_ROBIN" initial={[{ userId: 7, isFixed: false, priority: 2 }]} />);
    const sel = screen.getByTestId("host-priority-7") as HTMLSelectElement;
    expect(sel.value).toBe("2");
    fireEvent.change(sel, { target: { value: "4" } });
    expect(latest).toEqual([expect.objectContaining({ userId: 7, isFixed: false, priority: 4 })]);
    expect((screen.getByTestId("host-priority-7") as HTMLSelectElement).value).toBe("4");
  });
  it("fixed hosts show no priority editor", () => {
    render(<Harness schedulingType="COLLECTIVE" initial={[{ userId: 7, isFixed: true, priority: 2 }]} />);
    expect(screen.queryByTestId("host-priority-7")).toBeNull();
  });
});
