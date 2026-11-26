import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createUser, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };

describe("displayNames", () => {
  it("returns names only for the requested ids and nothing for unknown ids", async () => {
    await withRollback(async (tx) => {
      const tag = randomUUID().slice(0, 8);
      const first = await createUser(tx, ADMIN, {
        name: `สมชาย ${tag}`,
        email: `a-${tag}@test.invalid`,
        password: "correct horse battery staple",
      });
      const second = await createUser(tx, ADMIN, {
        name: `สมหญิง ${tag}`,
        email: `b-${tag}@test.invalid`,
        password: "correct horse battery staple",
      });

      const names = await displayNames(tx, [first.userId, randomUUID()]);
      expect([...names.entries()]).toEqual([[first.userId, `สมชาย ${tag}`]]);
      expect(names.has(second.userId)).toBe(false);
      expect((await displayNames(tx, [])).size).toBe(0);
    });
  });
});
