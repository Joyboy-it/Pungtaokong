import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { createUser, getTextSize, setTextSize } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };

async function newUser(tx: Tx): Promise<Actor> {
  const { userId } = await createUser(tx, ADMIN, {
    name: "ทดสอบ",
    email: `${randomUUID()}@preferences-test.invalid`,
    password: "test-password-12345",
  });
  return { id: userId, roles: ["maker"] };
}

describe("text size preference", () => {
  it("defaults to normal when nothing is stored", async () => {
    await withRollback(async (tx) => {
      const user = await newUser(tx);
      expect(await getTextSize(tx, user.id)).toBe("normal");
    });
  });

  it("is persisted per user and audited", async () => {
    await withRollback(async (tx) => {
      const user = await newUser(tx);
      await setTextSize(tx, user, "large");
      expect(await getTextSize(tx, user.id)).toBe("large");
      await setTextSize(tx, user, "xlarge");
      expect(await getTextSize(tx, user.id)).toBe("xlarge");

      const rows = await listAudit(tx, { entityType: "user_preference", entityId: user.id });
      expect(rows.map((r) => r.action)).toEqual(["set_text_size", "set_text_size"]);
      expect(rows[0]?.before).toEqual({ textSize: "normal" });
      expect(rows[0]?.after).toEqual({ textSize: "large" });
      expect(rows[1]?.before).toEqual({ textSize: "large" });
      expect(rows[1]?.after).toEqual({ textSize: "xlarge" });
    });
  });

  it("rejects values outside the list (INVALID_TEXT_SIZE)", async () => {
    await withRollback(async (tx) => {
      const user = await newUser(tx);
      for (const size of ["huge", "", "LARGE", "24"]) {
        await expect(setTextSize(tx, user, size as never)).rejects.toMatchObject({
          name: "IdentityError",
          code: "INVALID_TEXT_SIZE",
        });
      }
      expect(await getTextSize(tx, user.id)).toBe("normal");
    });
  });

  it("only changes the caller's own row", async () => {
    await withRollback(async (tx) => {
      const first = await newUser(tx);
      const second = await newUser(tx);
      await setTextSize(tx, first, "xlarge");
      expect(await getTextSize(tx, second.id)).toBe("normal");
    });
  });

  it("the database rejects an unknown text_size", async () => {
    await expect(
      withRollback(async (tx) => {
        const user = await newUser(tx);
        await tx.$executeRaw`INSERT INTO user_preferences (user_id, text_size) VALUES (${user.id}::uuid, 'huge')`;
      }),
    ).rejects.toThrow();
  });
});
