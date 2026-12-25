import prismock from "@calcom/testing/lib/__mocks__/prisma";

import { beforeEach, describe, expect, test } from "vitest";

import { invalidateCredential } from "./invalidateCredential";

async function makeCredential(invalid: boolean) {
  return prismock.credential.create({ data: { type: "google_calendar", key: {}, invalid } });
}

describe("invalidateCredential", () => {
  beforeEach(async () => {
    await prismock.credential.deleteMany();
  });

  test("returns true and flips a valid credential", async () => {
    const c = await makeCredential(false);
    expect(await invalidateCredential(c.id)).toBe(true);
    expect((await prismock.credential.findUnique({ where: { id: c.id } }))?.invalid).toBe(true);
  });

  test("returns false when already invalid", async () => {
    const c = await makeCredential(true);
    expect(await invalidateCredential(c.id)).toBe(false);
  });

  test("returns false for a missing credential", async () => {
    expect(await invalidateCredential(999999)).toBe(false);
  });

  test("concurrent invalidations report exactly one success", async () => {
    const c = await makeCredential(false);
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => invalidateCredential(c.id)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
