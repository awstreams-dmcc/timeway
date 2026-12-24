import { expect } from "@playwright/test";

import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { test } from "./lib/fixtures";
import { bookTimeSlot, getEmailsReceivedByUser, selectFirstAvailableTimeSlotNextMonth } from "./lib/testUtils";

/**
 * J8 Paid booking (docs/acceptance/timeway-v1.md on awasfie/salesos main):
 * book "Consultation" -> held until payment -> paid -> confirmed + receipt email -> cancel -> refund per policy,
 * amounts in the right currency.
 * The provider is the mock-payment-app (no live keys, no Stripe). Its callback endpoint (gated by
 * MOCK_PAYMENT_APP_ENABLED=1) runs the real handlePaymentSuccess, so confirmation and receipt emails are real.
 * Not asserted: Stripe test-card entry on the hosted page (needs a real card).
 */
test.use({ timezoneId: "Africa/Cairo", locale: "en-GB" });
test.describe.configure({ mode: "serial" });

test.afterEach(async ({ users }) => {
  await users.deleteAll();
});

const PRICE_MINOR = 25000;
const CURRENCY = "egp";

test("J8: paid booking is held, confirmed on payment, refunded on cancel", async ({ page, users, emails }) => {
  const host = await users.create({ name: "J8 Host" });

  // Mock payment app row + the host's credential for it (a real install does both)
  await prisma.app.upsert({
    where: { slug: "mock-payment-app" },
    update: { enabled: true },
    create: { slug: "mock-payment-app", dirName: "mock-payment-app", categories: ["payment"], enabled: true },
  });
  const credential = await prisma.credential.create({
    data: { type: "mock_payment", key: {}, userId: host.id, appId: "mock-payment-app" },
  });

  const eventType = await prisma.eventType.create({
    data: {
      title: "Consultation",
      slug: "consultation",
      length: 30,
      userId: host.id,
      metadata: {
        apps: {
          "mock-payment-app": {
            enabled: true,
            price: PRICE_MINOR,
            currency: CURRENCY,
            credentialId: credential.id,
            paymentOption: "ON_BOOKING",
            refundPolicy: "always",
          },
        },
      },
    },
  });
  await prisma.eventType.update({ where: { id: eventType.id }, data: { users: { connect: { id: host.id } } } });

  const visitorEmail = `j8-visitor-${Date.now()}@example.com`;
  await page.goto(`/${host.username}/consultation`);
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 200);
  await page.keyboard.press("Tab");
  await selectFirstAvailableTimeSlotNextMonth(page);
  await bookTimeSlot(page, { name: "J8 Visitor", email: visitorEmail });

  // PASS: held until payment (lands on the payment page, booking not confirmed)
  await page.waitForURL((u) => u.pathname.includes("/payment/"));
  const held = await prisma.booking.findFirst({
    where: { userId: host.id, attendees: { some: { email: visitorEmail } } },
    select: { id: true, uid: true, paid: true, status: true, payment: true },
  });
  expect(held?.paid, "held: not paid yet").toBe(false);
  expect(held?.status, "held: not confirmed before payment").not.toBe(BookingStatus.ACCEPTED);
  expect(held?.payment).toHaveLength(1);
  // PASS: amount in the right currency
  expect(held?.payment[0].amount).toBe(PRICE_MINOR);
  expect(held?.payment[0].currency.toLowerCase()).toBe(CURRENCY);

  // Payment succeeds at the provider: the mock provider's callback runs the real handlePaymentSuccess
  const settle = await page.request.post("/api/integrations/mock-payment-app/webhook", {
    data: { externalId: held!.payment[0].externalId },
  });
  expect(settle.status(), "provider callback accepted").toBe(200);
  expect((await settle.json()).outcome).toBe("paid");

  // PASS: confirmed on payment
  const paid = await prisma.booking.findUnique({
    where: { id: held!.id },
    select: { paid: true, status: true, payment: { select: { success: true } } },
  });
  expect(paid?.paid).toBe(true);
  expect(paid?.status).toBe(BookingStatus.ACCEPTED);
  expect(paid?.payment[0].success).toBe(true);

  // PASS: payment triggers the confirmation email (mailhog). handlePaymentSuccess sends it; a paid booking
  // sends no email before payment, so the organizer scheduled-email subject proves the real success path ran.
  // (Was "[Action Required] Confirmed:", the broken-integration notice sent when Daily failed; with Daily off
  // the organizer gets the normal scheduled email instead.)
  await expect
    .poll(async () => {
      const found = await getEmailsReceivedByUser({ emails, userEmail: host.email });
      return found?.items.some((m) => /^Consultation between J8 Host and J8 Visitor/.test(m.subject)) ?? false;
    })
    .toBe(true);
  const emailsAfterPayment =
    (await getEmailsReceivedByUser({ emails, userEmail: visitorEmail }))?.total ?? 0;

  // Cancel (the visitor's cancel path) -> refund per policy
  await page.goto(`/booking/${held!.uid}`);
  await page.locator('[data-testid="cancel"]').click();
  await page.locator('[data-testid="confirm_cancel"]').click();
  await expect(page.locator('[data-testid="cancelled-headline"]')).toBeVisible();

  // PASS: the visitor is emailed about the cancellation too (mailhog)
  await expect
    .poll(async () => (await getEmailsReceivedByUser({ emails, userEmail: visitorEmail }))?.total ?? 0)
    .toBeGreaterThan(emailsAfterPayment);

  const after = await prisma.booking.findUnique({
    where: { id: held!.id },
    select: { status: true, payment: { select: { refunded: true, amount: true, currency: true } } },
  });
  expect(after?.status).toBe(BookingStatus.CANCELLED);
  // PASS: refund recorded, same amount and currency
  expect(after?.payment[0].refunded, "refund recorded on cancel").toBe(true);
  expect(after?.payment[0].amount).toBe(PRICE_MINOR);
  expect(after?.payment[0].currency.toLowerCase()).toBe(CURRENCY);
});
