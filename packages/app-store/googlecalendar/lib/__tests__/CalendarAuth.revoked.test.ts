import prismock from "@calcom/testing/lib/__mocks__/prisma";
import "../__mocks__/features.repository";
import "../__mocks__/getGoogleAppKeys";
import "../__mocks__/googleapis";

import { OAuth2Client } from "googleapis-common";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { CalendarAuth } from "../CalendarAuth";
import { createCredentialForCalendarService } from "./utils";

const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("@calcom/emails/integration-email-service", () => ({
  sendRevokedCalendarCredentialEmail: sendEmail,
}));

// Make the next refresh reject exactly like Gaxios: a plain Error (name "Error") with the body on response.data
function failNextRefreshWith(error: Error) {
  const impl = vi.mocked(OAuth2Client).getMockImplementation() as (...a: unknown[]) => Record<string, unknown>;
  vi.mocked(OAuth2Client).mockImplementationOnce(function (...args: unknown[]) {
    const client = impl(...args);
    client.refreshToken = vi.fn().mockRejectedValue(error);
    return client;
  } as never);
}

async function revokedAuth() {
  const credential = await createCredentialForCalendarService({ user: { email: "owner@example.com" } });
  // expired access token so the refresh path runs
  const auth = new CalendarAuth({
    ...credential,
    key: { access_token: "a", refresh_token: "r", expiry_date: 1 },
  });
  return { auth, credential };
}

describe("revoked Google refresh token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("generic Error carrying Google invalid_grant body marks credential invalid and notifies once", async () => {
    const { auth, credential } = await revokedAuth();
    await prismock.credential.update({ where: { id: credential.id }, data: { invalid: false } });
    failNextRefreshWith(
      Object.assign(new Error("boom"), { response: { data: { error: "invalid_grant" } } })
    );
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith({ email: "owner@example.com", name: null });
  });

  test.each([
    ["empty body, 400 response", Object.assign(new Error("Request failed"), { response: { status: 400, data: {} } })],
    ["no data at all, 400 response", Object.assign(new Error("Request failed"), { response: { status: 400 } })],
    ["empty body, message carries code", Object.assign(new Error("invalid_grant"), { response: { data: {} } })],
  ])("%s marks credential invalid and notifies once", async (_n, err) => {
    const { auth, credential } = await revokedAuth();
    await prismock.credential.update({ where: { id: credential.id }, data: { invalid: false } });
    failNextRefreshWith(err);
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  test("exact shape captured from a real Google revoke (GaxiosError, message invalid_grant, status 400, body error+description)", async () => {
    // Captured 2026-12-26 by running OAuth2Client.refreshToken against revoked credential 11 (info+soak-g2).
    // ownKeys: stack, message, config, response, error, status; response.data = { error, error_description }.
    const { auth, credential } = await revokedAuth();
    await prismock.credential.update({ where: { id: credential.id }, data: { invalid: false } });
    failNextRefreshWith(
      Object.assign(new Error("invalid_grant"), {
        status: 400,
        response: {
          status: 400,
          data: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
        },
      })
    );
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  test("bare Error with only message invalid_grant and status 400 (no response object) is detected", async () => {
    const { auth, credential } = await revokedAuth();
    await prismock.credential.update({ where: { id: credential.id }, data: { invalid: false } });
    failNextRefreshWith(Object.assign(new Error("invalid_grant"), { status: 400 }));
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["500 empty body", Object.assign(new Error("x"), { response: { status: 500, data: {} } })],
    ["401 empty body", Object.assign(new Error("x"), { response: { status: 401, data: {} } })],
    ["400 with other code", Object.assign(new Error("x"), { response: { status: 400, data: { error: "invalid_request" } } })],
    ["network error, no response", Object.assign(new Error("ECONNRESET"), { code: "ECONNRESET" })],
  ])("%s does not invalidate or email", async (_n, err) => {
    const { auth, credential } = await revokedAuth();
    failNextRefreshWith(err);
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("non invalid_grant failure does not invalidate or email", async () => {
    const { auth, credential } = await revokedAuth();
    failNextRefreshWith(new Error("ETIMEDOUT"));
    await auth.getClient().catch(() => undefined);
    const row = await prismock.credential.findUnique({ where: { id: credential.id } });
    expect(row?.invalid).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("repeat invalid_grant on an already-invalid credential sends no second email", async () => {
    const { auth, credential } = await revokedAuth();
    await prismock.credential.update({ where: { id: credential.id }, data: { invalid: false } });
    for (let i = 0; i < 2; i++) {
      failNextRefreshWith(
        Object.assign(new Error("boom"), { response: { data: { error: "invalid_grant" } } })
      );
      await auth.getClient().catch(() => undefined);
    }
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
});
