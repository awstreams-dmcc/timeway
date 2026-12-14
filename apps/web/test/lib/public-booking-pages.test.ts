/**
 * Public booking pages (TW-BOOKING-404, 2026-12-15): /{username} and /{username}/{slug} have no session, so each
 * runs in the org resolved from the public username. Under RLS an unscoped read found no user and the page 404ed.
 * For a known user both pages must render (props, not notFound) inside that org's scope; an unknown user is a 404.
 */
import { getTwOrgContext } from "@calcom/prisma/tw-org-context";
import type { GetServerSidePropsContext } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORG = "6f1c2b1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b";
const seen: Record<string, unknown> = {};
const known = vi.hoisted(() => ({ names: new Set<string>() }));

const prismaMock = vi.hoisted(() => ({ $queryRaw: vi.fn() }));
vi.mock("@calcom/prisma", () => ({ prisma: prismaMock, default: prismaMock }));
vi.mock("@lib/handleOrgRedirect", () => ({ handleOrgRedirect: vi.fn().mockResolvedValue(null) }));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({ getServerSession: vi.fn().mockResolvedValue(null) }));
vi.mock("@calcom/features/bookings/lib/get-booking", () => ({ getBookingForReschedule: vi.fn() }));
vi.mock("@calcom/features/eventtypes/repositories/EventRepository", () => ({
  EventRepository: {
    getPublicEvent: vi.fn(async () => {
      seen.event = getTwOrgContext();
      return { id: 7, metadata: {}, users: [] };
    }),
  },
}));
vi.mock("@calcom/features/profile/lib/hideBranding", () => ({ shouldHideBrandingForUserEvent: vi.fn() }));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    async findUsersByUsername({ usernameList }: { usernameList: string[] }) {
      seen.user = getTwOrgContext();
      return usernameList.filter((u) => known.names.has(u)).map((u) => ({
        id: 1,
        username: u,
        name: u,
        profile: { organization: null },
        avatarUrl: null,
        bio: null,
        theme: null,
        brandColor: null,
        darkBrandColor: null,
        allowDynamicBooking: true,
        isPrivate: false,
        metadata: {},
        away: false,
        verified: true,
      }));
    }
    async findPlatformMembersByUsernames() {
      return [];
    }
  },
}));

const ctx = (params: Record<string, string>): GetServerSidePropsContext =>
  ({ req: { headers: { host: "timeway.co" } }, params, query: { ...params } }) as unknown as GetServerSidePropsContext;

describe("public booking pages resolve the org from the username", () => {
  beforeEach(() => {
    for (const k of Object.keys(seen)) delete seen[k];
    known.names = new Set(["awstreams-qa"]);
    prismaMock.$queryRaw.mockReset();
    // tw_resolve_org_for_user_slug: one row for a known user, none otherwise.
    prismaMock.$queryRaw.mockImplementation(async (_s: unknown, key: string) =>
      known.names.has(key) ? [{ id: 1, twOrgId: ORG }] : []
    );
  });

  it("/{username}/{slug} for a known user returns props inside the user's org", async () => {
    const { getServerSideProps } = await import("@server/lib/[user]/[type]/getServerSideProps");
    const res = (await getServerSideProps(ctx({ user: "awstreams-qa", type: "30min" }))) as Record<string, unknown>;
    expect(res.notFound).toBeUndefined();
    expect(res.props).toBeDefined();
    expect(seen.event).toEqual({ kind: "org", orgId: ORG });
  });

  it("/{username}/{slug} for an unknown user is a 404", async () => {
    const { getServerSideProps } = await import("@server/lib/[user]/[type]/getServerSideProps");
    expect(await getServerSideProps(ctx({ user: "nobody", type: "30min" }))).toEqual({ notFound: true });
  });

  it("/{username} for a known user reads the user inside the user's org (not notFound)", async () => {
    const { getServerSideProps } = await import("@server/lib/[user]/getServerSideProps");
    const res = (await getServerSideProps(ctx({ user: "awstreams-qa" }))) as Record<string, unknown>;
    expect(seen.user).toEqual({ kind: "org", orgId: ORG });
    expect(res.notFound).toBeUndefined();
  });

  it("/{username} for an unknown user is a 404 and never queries users", async () => {
    const { getServerSideProps } = await import("@server/lib/[user]/getServerSideProps");
    expect(await getServerSideProps(ctx({ user: "nobody" }))).toEqual({ notFound: true });
    expect(seen.user).toBeUndefined();
  });
});
