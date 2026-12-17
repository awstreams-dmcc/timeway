import { describe, expect, it } from "vitest";
import { isStaleActionError, runAction } from "./safeAction";

const msg = { stale: "Timeway was updated, reload", failed: "Something went wrong." };

describe("runAction (J9 stale server action)", () => {
  it("passes a result through", async () => {
    expect(await runAction(async () => ({ ok: true as const }), msg)).toEqual({ ok: true });
  });
  it("turns a 409 UnrecognizedActionError into the reload message", async () => {
    const e = Object.assign(new Error('Server Action "abc" was not found on the server.'), {
      name: "UnrecognizedActionError",
    });
    expect(isStaleActionError(e)).toBe(true);
    expect(
      await runAction(async () => {
        throw e;
      }, msg)
    ).toEqual({ ok: false, error: msg.stale });
  });
  it("turns any other rejection into the generic message", async () => {
    expect(
      await runAction(async () => {
        throw new Error("boom");
      }, msg)
    ).toEqual({ ok: false, error: msg.failed });
  });
});
