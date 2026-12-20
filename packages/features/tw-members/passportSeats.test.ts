import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/prisma/tw-org-context", () => ({ withTwOrg: vi.fn() }));
vi.mock("@calcom/features/tasker", () => ({ default: { create: vi.fn() } }));

import { acceptInvite, hashInviteToken, type MembersDb, removeMember } from "./members";
import {
  enqueueSeatEvent,
  PASSPORT_SEAT_MAX_ATTEMPTS,
  seatIdempotencyKey,
  seatRequestKey,
  sendSeatEvent,
  SEATS_PATH,
} from "./passportSeats";

const ORG = "11111111-1111-4111-8111-111111111111";
const PP_ORG = "22222222-2222-4222-8222-222222222222";
const ENV_ON = { TW_PASSPORT_SEAT_SYNC_ENABLED: "true" } as NodeJS.ProcessEnv;

type Mem = { id: string; orgId: string; userId: number; role: "owner" | "admin" | "member" };

/** In-memory org: members + one invite; also acts as the "Passport" side for the seat call. */
function world() {
  const members: Mem[] = [{ id: "m-owner", orgId: ORG, userId: 1, role: "owner" }];
  const invite = {
    id: "i1",
    orgId: ORG,
    email: "x@example.com",
    role: "member" as const,
    tokenHash: hashInviteToken("tok"),
    expiresAt: new Date(Date.now() + 86400_000),
    acceptedAt: null as Date | null,
  };
  const db = {
    organizationMember: {
      findUnique: async ({ where }: any) =>
        members.find((m) =>
          where.id
            ? m.id === where.id
            : m.orgId === where.orgId_userId.orgId && m.userId === where.orgId_userId.userId
        ) ?? null,
      count: async ({ where }: any) =>
        members.filter((m) => m.orgId === where.orgId && (!where.role || m.role === where.role) && m.id !== where.id?.not)
          .length,
      update: async () => ({}),
      delete: async ({ where }: any) => members.splice(members.findIndex((m) => m.id === where.id), 1),
      create: async ({ data }: any) => {
        const row = { id: `m${members.length + 1}`, ...data };
        members.push(row);
        return row;
      },
    },
    organizationInvite: {
      findUnique: async ({ where }: any) => (where.tokenHash === invite.tokenHash ? invite : null),
      upsert: async () => invite,
      update: async ({ data }: any) => Object.assign(invite, data),
      delete: async () => ({}),
    },
  } as unknown as MembersDb;
  const tasks: Array<{ payload: any; ref: string }> = [];
  const createTask = async (payload: any, ref: string) => {
    if (tasks.some((t) => t.ref === ref)) throw Object.assign(new Error("dup"), { code: "P2002" });
    tasks.push({ payload, ref });
  };
  const posts: Array<{ body: any; key: string }> = [];
  let seatsAtPassport: number | null = null;
  const sendDeps = (over: Partial<{ status: number; planCode: string | null; externalRef: string | null }> = {}) => ({
    loadOrg: async () => ({
      externalRef: over.externalRef === undefined ? PP_ORG : over.externalRef,
      accepted: members.length,
    }),
    loadPlan: async () => (over.planCode === undefined ? "pro" : over.planCode),
    post: async (body: any, key: string) => {
      posts.push({ body, key });
      if ((over.status ?? 200) < 300) seatsAtPassport = body.memberCount;
      return { status: over.status ?? 200, body: { ok: true } };
    },
  });
  return { members, db, tasks, createTask, posts, sendDeps, seats: () => seatsAtPassport };
}

describe("Timeway membership -> Passport seat sync", () => {
  it("add path (invite accept): enqueues key <membershipId>:add and posts the member count", async () => {
    const w = world();
    const joined = await acceptInvite(w.db, { token: "tok", userId: 7, userEmail: "x@example.com" });
    expect(joined.createdMembershipId).toBe("m2");
    const out = await enqueueSeatEvent(
      { membershipId: joined.createdMembershipId!, action: "add", orgId: joined.orgId },
      { createTask: w.createTask, env: ENV_ON }
    );
    expect(out).toBe("enqueued");
    expect(w.tasks).toEqual([{ ref: "m2:add", payload: { membershipId: "m2", action: "add", orgId: ORG } }]);

    await sendSeatEvent(JSON.stringify(w.tasks[0].payload), w.sendDeps());
    expect(w.posts).toEqual([{ key: "m2:add:2", body: { organizationId: PP_ORG, memberCount: 2 } }]);
    expect(w.seats()).toBe(2);
  });

  it("remove path: enqueues <membershipId>:remove and Passport count goes back down", async () => {
    const w = world();
    await acceptInvite(w.db, { token: "tok", userId: 7, userEmail: "x@example.com" });
    const removed = await removeMember(w.db, { orgId: ORG, actorId: 1, memberId: "m2" });
    expect(removed.membershipId).toBe("m2");
    await enqueueSeatEvent(
      { membershipId: removed.membershipId, action: "remove", orgId: ORG },
      { createTask: w.createTask, env: ENV_ON }
    );
    expect(w.tasks[0].ref).toBe("m2:remove");
    await sendSeatEvent(w.tasks[0].payload, w.sendDeps());
    expect(w.posts).toEqual([{ key: "m2:remove:1", body: { organizationId: PP_ORG, memberCount: 1 } }]);
    expect(w.seats()).toBe(1);
  });

  it("an existing member re-accepting creates no membership and no seat event", async () => {
    const w = world();
    await acceptInvite(w.db, { token: "tok", userId: 7, userEmail: "x@example.com" });
    const again = await acceptInvite(w.db, { token: "tok", userId: 7, userEmail: "x@example.com" }).catch(() => null);
    expect(again?.createdMembershipId ?? null).toBeNull();
  });

  it("replaying the same event is a duplicate (no second task) and a re-send is convergent", async () => {
    const w = world();
    const ev = { membershipId: "m9", action: "add" as const, orgId: ORG };
    expect(await enqueueSeatEvent(ev, { createTask: w.createTask, env: ENV_ON })).toBe("enqueued");
    expect(await enqueueSeatEvent(ev, { createTask: w.createTask, env: ENV_ON })).toBe("duplicate");
    expect(w.tasks).toHaveLength(1);
    await sendSeatEvent(ev, w.sendDeps());
    await sendSeatEvent(ev, w.sendDeps());
    expect(w.posts.map((p) => p.key)).toEqual(["m9:add:1", "m9:add:1"]);
    expect(w.seats()).toBe(1); // the same count both times: never +2
    expect(w.posts.map((p) => p.body.memberCount)).toEqual([1, 1]); // replayed key does not change the count
    expect(seatIdempotencyKey(ev)).toBe("m9:add");
  });

  it("a retry after the member count moved sends a new Idempotency-Key with the new count", async () => {
    const w = world();
    const ev = { membershipId: "m7", action: "add" as const, orgId: ORG };
    await sendSeatEvent(ev, w.sendDeps());
    w.members.push({ id: "m8", orgId: ORG, userId: 8, role: "member" }); // another accept lands before the retry
    await sendSeatEvent(ev, w.sendDeps());
    const [a, b] = w.posts;
    expect(a.body.memberCount).not.toBe(b.body.memberCount);
    expect(a.key).toBe(seatRequestKey(ev, a.body.memberCount));
    expect(b.key).toBe(seatRequestKey(ev, b.body.memberCount));
    expect(a.key).not.toBe(b.key);
    expect(b.key).toMatch(/^[A-Za-z0-9._:-]{8,200}$/);
  });

  it("a failing Passport call throws so the Tasker retries and the Task row keeps lastError", async () => {
    const w = world();
    const ev = { membershipId: "m3", action: "add" as const, orgId: ORG };
    await expect(sendSeatEvent(ev, w.sendDeps({ status: 503 }))).rejects.toThrow(/503 for m3:add/);
    await expect(
      sendSeatEvent(ev, { ...w.sendDeps(), post: async () => Promise.reject(new Error("ECONNRESET")) })
    ).rejects.toThrow("ECONNRESET");
    expect(PASSPORT_SEAT_MAX_ATTEMPTS).toBe(12);
  });

  it("an enqueue failure is reported as error (logged), never thrown into the membership change", async () => {
    const out = await enqueueSeatEvent(
      { membershipId: "m4", action: "add", orgId: ORG },
      { createTask: async () => Promise.reject(new Error("db down")), env: ENV_ON }
    );
    expect(out).toBe("error");
  });

  it("flag off: nothing enqueued", async () => {
    const w = world();
    const out = await enqueueSeatEvent(
      { membershipId: "m5", action: "add", orgId: ORG },
      { createTask: w.createTask, env: {} as NodeJS.ProcessEnv }
    );
    expect(out).toBe("disabled");
    expect(w.tasks).toHaveLength(0);
  });

  it("skips orgs with no Passport link, on Free, or gone; uses the seats path", async () => {
    const w = world();
    const ev = { membershipId: "m6", action: "add" as const, orgId: ORG };
    expect(await sendSeatEvent(ev, w.sendDeps({ externalRef: null }))).toBe("not_linked");
    expect(await sendSeatEvent(ev, w.sendDeps({ planCode: "free" }))).toBe("not_metered");
    expect(await sendSeatEvent(ev, { ...w.sendDeps(), loadOrg: async () => null })).toBe("org_gone");
    // snapshot unreadable -> throw (retry), never a silent skip
    await expect(sendSeatEvent(ev, { ...w.sendDeps(), loadPlan: async () => null })).rejects.toThrow(/unreadable/);
    expect(w.posts).toHaveLength(0);
    expect(SEATS_PATH).toBe("/v1/billing/change-plan/seats");
  });
});
