import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/prisma", () => ({ default: {} }));

import type { PaymentPageDeps } from "./getPaymentPageData";
import { getPaymentPageData } from "./getPaymentPageData";

const row = (over: Record<string, unknown> = {}) => ({
  id: 7,
  success: false,
  refunded: false,
  amount: 1000,
  currency: "usd",
  paymentOption: "ON_BOOKING",
  appId: "stripe",
  data: {
    id: "pi_1",
    client_secret: "pi_1_secret_x",
    stripeAccount: "acct_conn",
    stripe_publishable_key: "pk_test",
    customer: "cus_secret",
  },
  booking: {
    id: 3,
    uid: "bk-uid",
    title: "Consultation",
    startTime: new Date("2026-12-20T10:00:00Z"),
    endTime: new Date("2026-12-20T10:30:00Z"),
    status: "PENDING",
    paid: false,
    description: null,
    location: null,
    userId: 11,
    user: { name: "Q", username: "q", theme: null, hideBranding: false },
    eventType: {
      id: 40,
      title: "Consultation",
      length: 30,
      price: 1000,
      currency: "usd",
      metadata: null,
      successRedirectUrl: null,
      forwardParamsSuccessRedirect: null,
      recurringEvent: null,
      teamId: null,
    },
  },
  ...over,
});

const deps = (payment: unknown, account: string | null = "acct_conn"): PaymentPageDeps => ({
  findPayment: vi.fn().mockResolvedValue(payment),
  findStripeAccountId: vi.fn().mockResolvedValue(account),
});

describe("getPaymentPageData", () => {
  it("returns not_found for an unknown uid", async () => {
    expect(await getPaymentPageData("nope", deps(null))).toEqual({ kind: "not_found" });
  });

  it("redirects an already paid payment to the booking", async () => {
    const r = await getPaymentPageData("u", deps(row({ success: true })));
    expect(r).toEqual({ kind: "redirect", destination: "/booking/bk-uid" });
  });

  it("returns clientSecret and the Credential's connected account, and nothing else from payment.data", async () => {
    const r = await getPaymentPageData("u", deps(row()));
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.props.clientSecret).toBe("pi_1_secret_x");
    expect(r.props.stripeAccount).toBe("acct_conn");
    expect(r.props.payment.data).toEqual({});
    expect(JSON.stringify(r.props)).not.toContain("cus_secret");
    expect(JSON.stringify(r.props)).not.toContain("pk_test");
  });

  it("withholds the account when the credential no longer matches the intent's account", async () => {
    const r = await getPaymentPageData("u", deps(row(), "acct_other"));
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.props.stripeAccount).toBeNull();
  });

  it("has no account when there is no stripe_payment credential", async () => {
    const r = await getPaymentPageData("u", deps(row(), null));
    if (r.kind !== "ok") throw new Error("expected ok");
    expect(r.props.stripeAccount).toBeNull();
  });
});
