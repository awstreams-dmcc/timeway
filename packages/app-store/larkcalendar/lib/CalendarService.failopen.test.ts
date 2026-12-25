import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CredentialPayload } from "@calcom/types/Credential";

const { deleteCredential, selectedCalendarDelete, selectedCalendarDeleteMany, invalidateCredential } = vi.hoisted(
  () => ({
    deleteCredential: vi.fn(),
    selectedCalendarDelete: vi.fn(),
    selectedCalendarDeleteMany: vi.fn(),
    invalidateCredential: vi.fn(),
  })
);

vi.mock("@calcom/prisma", () => ({
  default: {
    credential: { delete: deleteCredential },
    selectedCalendar: { delete: selectedCalendarDelete, deleteMany: selectedCalendarDeleteMany },
  },
}));
vi.mock("../../_utils/invalidateCredential", () => ({ invalidateCredential }));
vi.mock("../../_utils/oauth/refreshOAuthTokens", () => ({ default: vi.fn() }));
vi.mock("../common", () => ({
  handleLarkError: vi.fn(),
  isExpired: () => true,
  LARK_HOST: "open.larksuite.com",
}));
vi.mock("../../feishucalendar/common", () => ({
  handleFeishuError: vi.fn(),
  isExpired: () => true,
  FEISHU_HOST: "open.feishu.cn",
}));

import FeishuCalendarService from "../../feishucalendar/lib/CalendarService";
import LarkCalendarService from "./CalendarService";

const credential = {
  id: 77,
  type: "lark_calendar",
  userId: 31,
  key: { access_token: "a", refresh_token: "r", expiry_date: 1, refresh_expires_date: 1 },
} as unknown as CredentialPayload;

describe.each([
  ["lark", LarkCalendarService, "lark_calendar"],
  ["feishu", FeishuCalendarService, "feishu_calendar"],
])("%s expired refresh token", (_name, Service, type) => {
  beforeEach(() => vi.clearAllMocks());

  it("marks the credential invalid and keeps selected calendars", async () => {
    const service = new Service({ ...credential, type } as CredentialPayload);
    await expect(
      (service as unknown as { auth: { getToken: () => Promise<string> } }).auth.getToken()
    ).rejects.toThrow(/refresh token expired/);

    expect(invalidateCredential).toHaveBeenCalledWith(77);
    expect(deleteCredential).not.toHaveBeenCalled();
    expect(selectedCalendarDelete).not.toHaveBeenCalled();
    expect(selectedCalendarDeleteMany).not.toHaveBeenCalled();
  });
});
