import { describe, expect, it, vi } from "vitest";
import { computeSeatUsage, countAcceptedMembers, seatPlanOf } from "./seats";

describe("seatPlanOf", () => {
  it("maps catalog codes, treats teams as team, rejects the rest", () => {
    expect(seatPlanOf("Pro")).toBe("pro");
    expect(seatPlanOf("teams")).toBe("team");
    expect(seatPlanOf("team")).toBe("team");
    expect(seatPlanOf("free")).toBe("free");
    expect(seatPlanOf("agency")).toBeNull();
    expect(seatPlanOf(null)).toBeNull();
  });
});

describe("computeSeatUsage", () => {
  it("Pro within allowance: 3 of 3, no extras, suggests Team", () => {
    expect(computeSeatUsage("pro", 3)).toMatchObject({
      allowance: 3,
      accepted: 3,
      extraSeats: 0,
      extraMonthlyCents: 0,
      extraSeatCents: 800,
      upgradeTo: "team",
    });
  });
  it("Pro with 5 members: 2 extra seats at $8 = $16", () => {
    expect(computeSeatUsage("pro", 5)).toMatchObject({ extraSeats: 2, extraMonthlyCents: 1600 });
  });
  it("Pro under allowance gives no upgrade prompt", () => {
    expect(computeSeatUsage("pro", 2)).toMatchObject({ extraSeats: 0, upgradeTo: null });
  });
  it("Team allows 10; 12 members = 2 extra at $7 = $14; no higher plan", () => {
    expect(computeSeatUsage("team", 10)).toMatchObject({ extraSeats: 0, upgradeTo: null });
    expect(computeSeatUsage("team", 12)).toMatchObject({
      extraSeats: 2,
      extraMonthlyCents: 1400,
      upgradeTo: null,
    });
  });
  it("Free sells no extra seats: over-allowance shows the count but costs 0 and prompts Pro", () => {
    expect(computeSeatUsage("free", 2)).toMatchObject({
      allowance: 1,
      extraSeats: 1,
      extraSeatCents: null,
      extraMonthlyCents: 0,
      upgradeTo: "pro",
    });
  });
  it("non-catalog plans are not seat-metered", () => {
    expect(computeSeatUsage("agency", 40)).toBeNull();
    expect(computeSeatUsage(null, 4)).toBeNull();
  });
  it("clamps negative and fractional counts", () => {
    expect(computeSeatUsage("pro", -2)?.accepted).toBe(0);
    expect(computeSeatUsage("pro", 4.9)?.extraSeats).toBe(1);
  });
});

describe("countAcceptedMembers", () => {
  it("counts organizationMember rows only (pending invites are a separate table)", async () => {
    const count = vi.fn(async () => 4);
    const tx = { organizationMember: { count }, organizationInvite: { count: vi.fn() } };
    expect(await countAcceptedMembers(tx, "o1")).toBe(4);
    expect(count).toHaveBeenCalledWith({ where: { orgId: "o1" } });
    expect(tx.organizationInvite.count).not.toHaveBeenCalled();
  });
});
