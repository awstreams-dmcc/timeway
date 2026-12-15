import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ENDPOINTS } from "./shared";

// Client calls like viewer.teams.create are routed to /api/trpc/<endpoint>/<proc>, where
// <endpoint> is the 2nd path segment and must be listed in ENDPOINTS. An unlisted router makes
// the link lookup throw before any fetch, so the button "does nothing" (t_1bce0656).
const VIEWER_ROUTERS_USED_BY_CLIENT = ["teams"];

describe("trpc ENDPOINTS", () => {
  it.each(VIEWER_ROUTERS_USED_BY_CLIENT)("routes viewer.%s.* to an endpoint with an API handler", (name) => {
    expect(ENDPOINTS).toContain(name);
    const handler = path.resolve(__dirname, `../../../apps/web/pages/api/trpc/${name}/[trpc].ts`);
    expect(existsSync(handler)).toBe(true);
  });
});
