import { describe, it, expect, vi } from "vitest";

import { ZUpdateInputSchema } from "./update.schema";
import { updateHandler } from "./update.handler";

vi.mock("@calcom/features/tw-activation/activation", () => ({ onEventTypeVisible: vi.fn() }));

vi.mock("@calcom/features/hashedLink/lib/repository/HashedLinkRepository", () => ({
  HashedLinkRepository: { create: () => ({ findLinksByEventTypeId: vi.fn().mockResolvedValue([]) }) },
}));
vi.mock("@calcom/features/hashedLink/lib/service/HashedLinkService", () => ({
  HashedLinkService: class {
    handleMultiplePrivateLinks = vi.fn();
  },
}));

function makeCtx() {
  const update = vi.fn().mockImplementation(async ({ data }) => ({
    id: 36,
    slug: "30min",
    schedulingType: null,
    metadata: data.metadata,
  }));
  const prisma = {
    eventType: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        title: "30 min",
        hidden: false,
        twOrgId: null,
        userId: 1,
        locations: [],
        description: "",
        seatsPerTimeSlot: null,
        recurringEvent: null,
        maxActiveBookingsPerBooker: null,
        fieldTranslations: [],
        isRRWeightsEnabled: false,
        hosts: [],
        calVideoSettings: null,
        children: [],
        hostGroups: [],
        team: null,
      }),
      update,
    },
    hostLocation: { deleteMany: vi.fn() },
    hostGroup: { deleteMany: vi.fn() },
    hashedLink: { findMany: vi.fn().mockResolvedValue([]) },
  };
  return { prisma, update };
}

describe("event-type update writes metadata.twReminder60Min (timeway#471 follow-up)", () => {
  for (const flag of [true, false]) {
    it(`passes twReminder60Min: ${flag} through the input schema to prisma update`, async () => {
      const parsed = ZUpdateInputSchema.parse({ id: 36, metadata: { twReminder60Min: flag } });
      expect(parsed.metadata?.twReminder60Min).toBe(flag);
      const { prisma, update } = makeCtx();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ctx: any = { user: { id: 1, profile: { id: 1 }, organizationId: null, username: "u" }, prisma };
      await updateHandler({ ctx, input: parsed }).catch((e) => {
        if (!update.mock.calls.length) throw e;
      });
      expect(update).toHaveBeenCalledTimes(1);
      expect(update.mock.calls[0][0].data.metadata).toEqual({ twReminder60Min: flag });
    });
  }
});
