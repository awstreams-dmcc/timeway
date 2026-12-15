import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The shared module setup stubs @calcom/trpc/react. This test needs the real client so the real
// ENDPOINTS routing is exercised: an unlisted router makes the link lookup throw before any fetch.
vi.unmock("@calcom/trpc/react");

import { trpc } from "@calcom/trpc/react";

import { NewTeamForm, TeamsList } from "./teams-view";

type Row = {
  id: number;
  name: string;
  slug: string | null;
  canManage: boolean;
  members: never[];
};

const envelope = (data: unknown) => ({ result: { data: { json: data } } });

describe("t_1bce0656 Create team on /settings/teams/new", () => {
  let teams: Row[];
  let calls: { url: string; method: string }[];

  beforeEach(() => {
    teams = [];
    calls = [];
    const fetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      const isBatch = url.includes("batch=1");
      let data: unknown;
      if (url.includes("/api/trpc/teams/create")) {
        const row = {
          id: 1,
          name: "Sales",
          slug: "sales",
          canManage: true,
          members: [] as never[],
        };
        teams.push(row);
        data = row;
      } else if (url.includes("/api/trpc/teams/list")) {
        data = teams;
      } else {
        data = null;
      }
      const body = isBatch ? [envelope(data)] : envelope(data);
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    vi.stubGlobal("fetch", fetchMock);
    window.fetch = fetchMock as typeof window.fetch;
  });

  afterEach(() => vi.unstubAllGlobals());

  it("clicking Create team fires teams.create to /api/trpc/teams and the new team row appears", async () => {
    const Harness = trpc.withTRPC(() => (
      <>
        <NewTeamForm />
        <TeamsList />
      </>
    ));
    render(<Harness />);

    fireEvent.change(screen.getByTestId("team-name-input"), {
      target: { value: "Sales" },
    });
    fireEvent.click(screen.getByTestId("create-team-submit"));

    await waitFor(() =>
      expect(calls.some((c) => c.url.includes("/api/trpc/teams/create"))).toBe(
        true
      )
    );
    const create = calls.find((c) => c.url.includes("/api/trpc/teams/create"));
    expect(create?.method).toBe("POST");

    const row = await screen.findByTestId("teams-list");
    expect(row).toHaveTextContent("Sales");
  });
});
