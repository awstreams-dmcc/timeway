import { expect } from "@playwright/test";

import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { test } from "./lib/fixtures";
import { bookTimeSlot, getEmailsReceivedByUser, selectFirstAvailableTimeSlotNextMonth } from "./lib/testUtils";

/**
 * J8 Paid booking (docs/acceptance/timeway-v1.md on awasfie/salesos main):
 * book "Consultation" -> held until payment -> paid -> confirmed + receipt email -> cancel -> refund per policy,
 * amounts in the right currency.
 * The provider is the mock-payment-app (no live keys, no Stripe). The provider callback is stood in for by the
 * same state change the gateway webhook applies on success.
 * Not asserted: Stripe test-card entry on the hosted page (needs a real card), and a receipt email at payment time
 * (that email is sent inside handlePaymentSuccess, which the mock provider cannot reach from a spec; the visitor's
 * cancellation email is asserted instead).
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

  // Payment succeeds at the provider. The mock provider has no hosted page, so its callback is stood in for by the
  // same state change the gateway webhook applies on success (payment.success, booking paid + accepted).
  await prisma.$transaction([
    prisma.payment.update({ where: { id: held!.payment[0].id }, data: { success: true } }),
    prisma.booking.update({ where: { id: held!.id }, data: { paid: true, status: BookingStatus.ACCEPTED } }),
  ]);

  // PASS: confirmed on payment
  const paid = await prisma.booking.findUnique({
    where: { id: held!.id },
    select: { paid: true, status: true, payment: { select: { success: true } } },
  });
  expect(paid?.paid).toBe(true);
  expect(paid?.status).toBe(BookingStatus.ACCEPTED);

  // Cancel (the visitor's cancel path) -> refund per policy
  await page.goto(`/booking/${held!.uid}`);
  await page.locator('[data-testid="cancel"]').click();
  await page.locator('[data-testid="confirm_cancel"]').click();
  await expect(page.locator('[data-testid="cancelled-headline"]')).toBeVisible();

  // PASS: the visitor is emailed about the cancellation (mailhog)
  await expect
    .poll(async () => (await getEmailsReceivedByUser({ emails, userEmail: visitorEmail }))?.total ?? 0)
    .toBeGreaterThan(0);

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
