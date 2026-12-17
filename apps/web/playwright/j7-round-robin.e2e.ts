/**
 * J7 acceptance (docs/acceptance/timeway-v1.md on awstreams-dmcc/salesos): "Team call" round-robin.
 *
 *   Journey: book "Team call" three times.
 *   PASS:    assignments alternate A/B/A, each host gets the right notifications,
 *            no double-booking against either calendar.
 *
 * Fixtures are created per run (QA-org style: a team with two members A and B, round-robin
 * "Team call"); test data only, no live keys, no prod writes. Which member is "A" is whoever the
 * scheduler hands the first booking to (both start with no bookings); the assertion is the
 * alternation: booking 1 and 3 share a host, booking 2 goes to the other.
 */
import { expect } from "@playwright/test";

import { prisma } from "@calcom/prisma";
import { SchedulingType } from "@calcom/prisma/enums";

import { test } from "./lib/fixtures";
import { bookTimeSlot, getEmailsReceivedByUser } from "./lib/testUtils";

test.describe.configure({ mode: "serial" });
test.afterEach(({ users }) => users.deleteAll());

const TEAM_CALL_SLUG = "team-call";

test("J7 round-robin team booking: three bookings alternate A/B/A, notify the right host, never overlap", async ({
  page,
  users,
  emails,
}) => {
  const memberA = await users.create(
    { name: "J7 Member A" },
    {
      hasTeam: true,
      teammates: [{ name: "J7 Member B" }],
      schedulingType: SchedulingType.ROUND_ROBIN,
      teamEventTitle: "Team call",
      teamEventSlug: TEAM_CALL_SLUG,
    }
  );
  const memberB = users.get().find((u) => u.name === "J7 Member B");
  expect(memberB, "fixture must create member B").toBeTruthy();
  const { team } = await memberA.getFirstTeamMembership();
  const teamEvent = await memberA.getFirstTeamEvent(team.id, SchedulingType.ROUND_ROBIN);
  expect(teamEvent.slug).toBe(TEAM_CALL_SLUG);
  const hostIds = [memberA.id, memberB!.id];
  const emailOf = (id: number) => (id === memberA.id ? memberA.email : memberB!.email);

  const bookings: { uid: string; userId: number; start: number; end: number; attendee: string }[] = [];

  for (let n = 0; n < 3; n++) {
    const attendeeEmail = `j7-visitor-${n}-${Date.now()}@example.com`;
    await test.step(`visitor books "Team call" #${n + 1}`, async () => {
      await page.goto(`/team/${team.slug}/${TEAM_CALL_SLUG}`);
      // Slot n of the first available day next month: three distinct, non-overlapping times
      // (the default team event is 30 min and slots are offered back to back).
      await selectNthSlot(page, n);
      await bookTimeSlot(page, { name: `J7 Visitor ${n + 1}`, email: attendeeEmail });
      await page.waitForURL((url) => url.pathname.startsWith("/booking"));
      await expect(page.locator("[data-testid=success-page]")).toBeVisible();

      const booking = await prisma.booking.findFirstOrThrow({
        where: { eventTypeId: teamEvent.id, attendees: { some: { email: attendeeEmail } } },
        select: { uid: true, userId: true, startTime: true, endTime: true, status: true },
      });
      expect(booking.status).toBe("ACCEPTED");
      expect(hostIds, "booking must be assigned to a team member").toContain(booking.userId);
      bookings.push({
        uid: booking.uid,
        userId: booking.userId!,
        start: booking.startTime.getTime(),
        end: booking.endTime.getTime(),
        attendee: attendeeEmail,
      });
    });
  }

  await test.step("assignments alternate A/B/A", async () => {
    const [first, second, third] = bookings.map((b) => b.userId);
    expect(second, "second booking goes to the other host").not.toBe(first);
    expect(third, "third booking returns to the first host").toBe(first);
  });

  await test.step("no double-booking against either calendar", async () => {
    expect(new Set(bookings.map((b) => b.start)).size).toBe(3);
    for (const hostId of hostIds) {
      const mine = bookings.filter((b) => b.userId === hostId).sort((x, y) => x.start - y.start);
      for (let i = 1; i < mine.length; i++) {
        expect(mine[i].start, `host ${hostId} bookings overlap`).toBeGreaterThanOrEqual(mine[i - 1].end);
      }
    }
    // The DB agrees: each host has exactly the bookings the visitor saw.
    for (const hostId of hostIds) {
      const count = await prisma.booking.count({
        where: { userId: hostId, eventTypeId: teamEvent.id, status: "ACCEPTED" },
      });
      expect(count).toBe(bookings.filter((b) => b.userId === hostId).length);
    }
  });

  await test.step("each host gets the right notification, the other host gets none", async () => {
    // Mailhog is on in CI (E2E_TEST_MAILHOG_ENABLED=1); the fixture is a no-op elsewhere.
    const subjectsOf = async (email: string) =>
      (await getEmailsReceivedByUser({ emails, userEmail: email, waitForEmailMs: 2000 }))?.items.map(
        (m) => m.subject
      );
    const hostSubjects = new Map<number, string[] | undefined>();
    for (const id of hostIds) hostSubjects.set(id, await subjectsOf(emailOf(id)));
    for (const [n, b] of bookings.entries()) {
      const visitorSubjects = await subjectsOf(b.attendee);
      if (visitorSubjects) {
        expect(visitorSubjects.length, `visitor ${n + 1} confirmation`).toBeGreaterThanOrEqual(1);
      }
      const marker = `J7 Visitor ${n + 1}`;
      for (const id of hostIds) {
        const subjects = hostSubjects.get(id);
        if (!subjects) continue;
        const mentions = subjects.some((subj) => subj.includes(marker));
        if (id === b.userId) expect(mentions, `assigned host ${id} notified of ${marker}`).toBe(true);
        else expect(mentions, `other host ${id} must not be notified of ${marker}`).toBe(false);
      }
    }
  });
});

test("J7 Save on a team event type sends eventTypesHeavy.update and persists (dead header Save regression)", async ({
  page,
  users,
}) => {
  const memberA = await users.create(
    { name: "J7 Saver A" },
    {
      hasTeam: true,
      teammates: [{ name: "J7 Saver B" }],
      schedulingType: SchedulingType.ROUND_ROBIN,
      teamEventTitle: "Team call",
      teamEventSlug: TEAM_CALL_SLUG,
    }
  );
  const { team } = await memberA.getFirstTeamMembership();
  const teamEvent = await memberA.getFirstTeamEvent(team.id, SchedulingType.ROUND_ROBIN);
  await memberA.apiLogin();
  await page.goto(`/event-types/${teamEvent.id}?tabName=setup`);
  const title = page.locator("[name=title]");
  await title.waitFor();
  const newTitle = `Team call ${Date.now()}`;
  await title.fill(newTitle);
  const saveButton = page.getByTestId("update-eventtype");
  await expect(saveButton).toBeEnabled();
  // The header Save sits outside the form; a streamed hidden copy of the form used to swallow the
  // click natively (no request). Read the actual request, not just the toast.
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("eventTypesHeavy/update") && r.method() === "POST", {
      timeout: 15_000,
    }),
    saveButton.click(),
  ]);
  expect(request.postData() ?? "").toContain(`"id":${teamEvent.id}`);
  await expect
    .poll(async () => (await prisma.eventType.findUniqueOrThrow({ where: { id: teamEvent.id } })).title)
    .toBe(newTitle);
});

async function selectNthSlot(page: import("@playwright/test").Page, n: number) {
  // The booker hydrates the calendar after the first user input (headless never produces one on its
  // own, see j3-book.e2e.ts). Send the input a visitor would, then pick slot n of the first day.
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 200);
  await page.keyboard.press("Tab");
  const incrementMonth = page.getByTestId("incrementMonth");
  await incrementMonth.waitFor({ timeout: 30_000 });
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).waitFor();
  const scheduleResponse = page.waitForResponse(
    (resp) => resp.url().includes("getSchedule") && resp.status() === 200
  );
  await incrementMonth.click();
  await scheduleResponse;
  const day = page.locator('[data-testid="day"][data-disabled="false"]').nth(0);
  await day.waitFor();
  await day.click();
  const slot = page.locator('[data-testid="time"]').nth(n);
  await slot.waitFor();
  await slot.click();
}
