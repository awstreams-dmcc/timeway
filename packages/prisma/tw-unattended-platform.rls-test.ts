/**
 * t_e15a3c7a (J6 follow-up): a cron / webhook handler wrapped with withTwPlatformJob sees rows of
 * EVERY org under FORCE RLS; the same read unwrapped sees none. Real pool as timeway_app
 * (NOBYPASSRLS), through the production `prisma` client. Tables: Booking (forced RLS, 20261105120200)
 * and tw_custom_hostname (RLS, 20261019180000), the two tables the audited cron routes read.
 *
 * Env (CI `rls` job): DATABASE_URL = timeway_app, DATABASE_POOL_MAX=1, RLS_ADMIN_DATABASE_URL.
 * Missing env FAILS the suite.
 */
import { randomUUID } from "node:crypto";
import process from "node:process";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TW_UNATTENDED_PLATFORM_REASONS, withTwPlatformJob } from "../lib/server/tw-org-scope/unattended";
import { prisma } from "./index";

const ADMIN_URL = process.env.RLS_ADMIN_DATABASE_URL;

describe("unattended platform scope under forced RLS (timeway_app, real pool)", () => {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  const orgA = randomUUID();
  const orgB = randomUUID();
  const tag = randomUUID().slice(0, 8);
  const userIds: number[] = [];
  const bookingUids: string[] = [];
  const hostnames = [`a-${tag}.rls.invalid`, `b-${tag}.rls.invalid`];

  beforeAll(async () => {
    expect(ADMIN_URL, "RLS_ADMIN_DATABASE_URL must be set; this suite is never skipped").toBeTruthy();
    expect(process.env.DATABASE_POOL_MAX).toBe("1");
    await admin.connect();
    await admin.query("begin");
    await admin.query("select set_config('app.tw_platform', 'on', true)");
    await admin.query(
      `insert into tw_organization (id, slug, name, "updatedAt") values ($1, $2, 'A', now()), ($3, $4, 'B', now())`,
      [orgA, `u-a-${tag}`, orgB, `u-b-${tag}`]
    );
    for (const [o, org] of [["a", orgA], ["b", orgB]] as const) {
      const u = await admin.query(
        `insert into users (email, username, uuid, "twOrgId") values ($1, $2, gen_random_uuid(), $3) returning id`,
        [`unatt-${o}-${tag}@rls.invalid`, `unatt-${o}-${tag}`, org]
      );
      userIds.push(u.rows[0].id);
      const uid = `unatt-${o}-${tag}`;
      bookingUids.push(uid);
      await admin.query(
        `insert into "Booking" (uid, title, "startTime", "endTime", "userId", "twOrgId") values ($1, 'x', now(), now(), $2, $3)`,
        [uid, u.rows[0].id, org]
      );
      await admin.query(
        `insert into tw_custom_hostname (id, "orgId", hostname, "updatedAt") values (gen_random_uuid(), $1, $2, now())`,
        [org, `${o}-${tag}.rls.invalid`]
      );
    }
    await admin.query("commit");
  });

  afterAll(async () => {
    await admin.query("begin");
    await admin.query("select set_config('app.tw_platform', 'on', true)");
    await admin.query(`delete from tw_custom_hostname where hostname = any($1)`, [hostnames]);
    await admin.query(`delete from "Booking" where uid = any($1)`, [bookingUids]);
    await admin.query(`delete from users where id = any($1)`, [userIds]);
    await admin.query(`delete from tw_organization where id in ($1, $2)`, [orgA, orgB]);
    await admin.query("commit");
    await admin.end();
    await prisma.$disconnect();
  });

  const readBookings = () =>
    prisma.booking.findMany({ where: { uid: { in: bookingUids } }, select: { uid: true } });
  const readHostnames = () =>
    prisma.twCustomHostname.findMany({ where: { hostname: { in: hostnames } }, select: { hostname: true } });

  it("unwrapped (no scope) a cron read of Booking and tw_custom_hostname returns 0 rows: the J6 failure", async () => {
    expect(await readBookings()).toHaveLength(0);
    expect(await readHostnames()).toHaveLength(0);
  });

  it.each(TW_UNATTENDED_PLATFORM_REASONS)("withTwPlatformJob('%s') sees both orgs' rows", async (reason) => {
    const job = withTwPlatformJob(reason, async () => ({
      bookings: (await readBookings()).map((b) => b.uid).sort(),
      hostnames: (await readHostnames()).map((h) => h.hostname).sort(),
    }));
    expect(await job()).toEqual({ bookings: [...bookingUids].sort(), hostnames: [...hostnames].sort() });
  });

  it("scope is released after the job: the next unscoped read sees 0 rows again", async () => {
    await withTwPlatformJob("sendBookingReminders", readBookings)();
    expect(await readBookings()).toHaveLength(0);
  });
});
