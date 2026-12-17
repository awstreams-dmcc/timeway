/**
 * J5 acceptance — Reschedule / cancel (docs/acceptance/timeway-v1.md on awasfie/salesos main, journey J5).
 *
 * Journey: a visitor books, then from the links in the confirmation email reschedules once, then cancels.
 * PASS lines covered here (CI has no live keys, so mail goes to the job's own MailHog, nothing leaves the runner):
 *   - both links work on a phone-sized viewport (reschedule link and cancel link are taken from the email HTML);
 *   - the new time is reflected everywhere: the success page, the new booking row, the old row is CANCELLED and the
 *     new row points back at it, the "rescheduled" email carries the new time;
 *   - a cancel notice reaches the attendee by email, with an ICS attachment of METHOD:CANCEL (calendar update);
 *   - after the cancel the booking is CANCELLED and its reschedule link lands on the cancelled page.
 * Not covered (needs live keys, stays with Claude's/Wasfie's run): the WhatsApp message and the Google Calendar
 * write. This test only runs against the seeded test org of the job (no prod, no real recipients).
 */
import { randomUUID } from "node:crypto";

import { expect } from "@playwright/test";

import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { IS_MAILHOG_ENABLED } from "@calcom/lib/constants";

import type { createEmailsFixture } from "../fixtures/emails";
import { test } from "../lib/fixtures";
import { bookTimeSlot, confirmReschedule, selectFirstAvailableTimeSlotNextMonth } from "../lib/testUtils";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 } });

// MailHog v1 returns the raw MIME message: decode every quoted-printable / base64 part into one searchable string.
type MailMessage = { Content: { Body: string } };
function decodedParts(msg: MailMessage): string {
  const body = msg.Content.Body;
  // quoted-printable (soft line breaks, =XX escapes) is applied to the whole message: every text part of Cal's mail uses it
  const qp = body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // base64 parts (the ICS attachment) are decoded and appended
  const b64 = Array.from(body.matchAll(/Content-Transfer-Encoding:\s*base64\r?\n(?:[^\r\n]+\r?\n)*?\r?\n([A-Za-z0-9+/=\r\n]+)/gi)).map((m) =>
    Buffer.from(m[1].replace(/\s+/g, ""), "base64").toString("utf8")
  );
  return [qp, ...b64].join("\n");
}

async function waitForMail(
  emails: ReturnType<typeof createEmailsFixture>,
  to: string,
  subjectMatches: RegExp,
  alreadySeen: Set<string> = new Set()
): Promise<{ id: string; msg: MailMessage }> {
  let found: { id: string; msg: MailMessage } | undefined;
  await expect
    .poll(
      async () => {
        const res = await emails.search(to, "to");
        const hit = res?.items.find(
          (m) => subjectMatches.test(String(m.Content.Headers.Subject?.[0])) && !alreadySeen.has(m.ID)
        );
        if (hit) found = { id: hit.ID, msg: hit as unknown as MailMessage };
        return !!hit;
      },
      { timeout: 30_000, intervals: [500, 1000, 2000], message: `mail to ${to} matching ${subjectMatches}` }
    )
    .toBe(true);
  return found as { id: string; msg: MailMessage };
}

function linkFrom(html: string, pathPart: RegExp): string {
  const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g)).map((m) => m[1].replace(/&amp;/g, "&"));
  const link = hrefs.find((h) => pathPart.test(h));
  expect(link, `no link matching ${pathPart} in the email`).toBeTruthy();
  return link as string;
}

test.afterEach(({ users }) => users.deleteAll());

test("J5: visitor reschedules once from the email link, then cancels; every surface follows", async ({
  page,
  users,
  emails,
}) => {
  // A skipped acceptance test would satisfy the gate silently: no MailHog is a failure, not a skip.
  expect(IS_MAILHOG_ENABLED, "E2E_TEST_MAILHOG_ENABLED=1 and MailHog are required").toBe(true);
  test.setTimeout(test.info().timeout * 4);

  const host = await users.create();
  const attendeeEmail = `j5-${randomUUID()}@example.com`;
  const attendeeName = "J5 Visitor";

  // --- J3 precondition: the visitor books on the public page (not part of J5's PASS, it makes the booking J5 acts on).
  await page.goto(`/${host.username}/${host.eventTypes[0].slug}`);
  // The first hydration of the booker on a cold production server can exceed the CI action timeout: wait for it once.
  await page.getByTestId("incrementMonth").waitFor({ timeout: 90_000 });
  await selectFirstAvailableTimeSlotNextMonth(page);
  await bookTimeSlot(page, { name: attendeeName, email: attendeeEmail });
  await expect(page.locator("[data-testid=success-page]")).toBeVisible();

  const original = await prisma.booking.findFirstOrThrow({
    where: { userId: host.id, attendees: { some: { email: attendeeEmail } } },
  });
  expect(original.status).toBe(BookingStatus.ACCEPTED);

  // --- J5 step 1: open the reschedule link from the confirmation email.
  const confirmation = await waitForMail(emails, attendeeEmail, /.+/);
  const rescheduleHref = linkFrom(decodedParts(confirmation.msg), new RegExp(`/reschedule/${original.uid}`));
  const cancelHrefOriginal = linkFrom(decodedParts(confirmation.msg), new RegExp(`/booking/${original.uid}.*cancel=true`));
  expect(cancelHrefOriginal).toContain("cancel=true");

  await page.goto(rescheduleHref);
  // The booker opens on the old slot; pick the first slot of next month (always different from the original,
  // the original was made on the first available slot of next month too, so choose the second day).
  const secondDay = page.locator('[data-testid="day"][data-disabled="false"]').nth(1);
  await page.getByTestId("incrementMonth").waitFor();
  await page.locator('[data-testid="day"][data-disabled="false"]').nth(0).waitFor();
  await page.getByTestId("incrementMonth").click();
  await secondDay.waitFor();
  await secondDay.click();
  await page.locator('[data-testid="time"]').nth(0).click();
  await confirmReschedule(page);
  await expect(page.locator("[data-testid=success-page]")).toBeVisible();

  // new time reflected in the DB and on the success page, old booking retired
  const rescheduledFrom = await prisma.booking.findFirstOrThrow({ where: { uid: original.uid } });
  const updated = await prisma.booking.findFirstOrThrow({ where: { fromReschedule: original.uid } });
  expect(rescheduledFrom.status).toBe(BookingStatus.CANCELLED);
  expect(rescheduledFrom.rescheduled).toBe(true);
  expect(updated.status).toBe(BookingStatus.ACCEPTED);
  expect(updated.startTime.getTime()).not.toBe(original.startTime.getTime());
  expect(page.url()).toContain(updated.uid);

  // reschedule notice by email carries the new booking links
  const rescheduleMail = await waitForMail(
    emails,
    attendeeEmail,
    /.+/,
    new Set([confirmation.id])
  );
  const cancelHref = linkFrom(decodedParts(rescheduleMail.msg), new RegExp(`/booking/${updated.uid}.*cancel=true`));

  // --- J5 step 2: cancel from the (new) email link.
  const seenBeforeCancel = new Set([confirmation.id, rescheduleMail.id]);
  await page.goto(cancelHref);
  await page.locator('[data-testid="cancel_reason"]').fill("J5 acceptance cancel");
  await page.locator('[data-testid="confirm_cancel"]').click();
  await expect(page.locator('[data-testid="cancelled-headline"]')).toBeVisible();

  await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { uid: updated.uid } })).status).toBe(
    BookingStatus.CANCELLED
  );
  const cancelled = await prisma.booking.findUniqueOrThrow({ where: { uid: updated.uid } });
  expect(cancelled.cancellationReason).toBe("J5 acceptance cancel");

  // cancel notice by email, with a calendar cancel (ICS METHOD:CANCEL)
  const cancelMail = await waitForMail(emails, attendeeEmail, /^Canceled:/i, seenBeforeCancel);
  const raw = decodedParts(cancelMail.msg);
  expect(raw).toMatch(/METHOD:CANCEL/);

  // the cancelled booking can no longer be rescheduled from its link
  await page.goto(`/reschedule/${updated.uid}`);
  expect(page.url()).not.toContain("rescheduleUid");
  await expect(page.locator('[data-testid="cancelled-headline"]')).toBeVisible();
});
