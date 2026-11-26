import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { list, record } from "@/modules/audit";
import { loadEnvFile } from "@/lib/env";
import type { Tx } from "@/lib/db";

loadEnvFile(".env.test");
const databaseConfigured = Boolean(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);

describe.skipIf(!databaseConfigured)("audit", () => {
  let disconnect: () => Promise<void>;
  let withRollback: (fn: (tx: Tx) => Promise<void>) => Promise<void>;

  beforeAll(async () => {
    const db = await import("../helpers/db");
    disconnect = db.disconnect;
    withRollback = db.withRollback;
  });

  afterAll(async () => {
    await disconnect();
  });
  it("record then list returns the event with actor and reason", async () => {
    await withRollback(async (tx) => {
      const entityId = randomUUID();
      const actorId = randomUUID();
      await record(tx, {
        actorId,
        entityType: "expense",
        entityId,
        action: "create",
        reason: "ทดสอบ",
        before: null,
        after: { amount: "10.00" },
      });
      const rows = await list(tx, { entityType: "expense", entityId });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId,
        entityType: "expense",
        entityId,
        action: "create",
        reason: "ทดสอบ",
        after: { amount: "10.00" },
      });
    });
  });

  it("list filters by entityType and entityId", async () => {
    await withRollback(async (tx) => {
      const keep = randomUUID();
      const other = randomUUID();
      await record(tx, { entityType: "expense", entityId: keep, action: "create" });
      await record(tx, { entityType: "donation", entityId: other, action: "create" });
      const rows = await list(tx, { entityType: "expense", entityId: keep });
      expect(rows.map((row) => row.entityId)).toEqual([keep]);
    });
  });

  it("list returns events written in one transaction in the order they happened", async () => {
    await withRollback(async (tx) => {
      const entityId = randomUUID();
      const actions = ["a", "b", "c", "d", "e", "f"];
      for (const action of actions) {
        await record(tx, { entityType: "expense", entityId, action });
      }
      const rows = await list(tx, { entityType: "expense", entityId });
      expect(rows.map((row) => row.action)).toEqual(actions);
    });
  });

  it("raw UPDATE on audit_logs fails with append-only", async () => {
    await expect(
      withRollback(async (tx) => {
        const created = await record(tx, {
          entityType: "expense",
          entityId: randomUUID(),
          action: "create",
        });
        await tx.$executeRawUnsafe(`UPDATE audit_logs SET action = 'tamper' WHERE id = '${created.id}'`);
      }),
    ).rejects.toThrow(/append-only/);
  });

  it("raw DELETE fails", async () => {
    await expect(
      withRollback(async (tx) => {
        const created = await record(tx, {
          entityType: "expense",
          entityId: randomUUID(),
          action: "create",
        });
        await tx.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = '${created.id}'`);
      }),
    ).rejects.toThrow(/append-only/);
  });

  it("raw TRUNCATE fails", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe("TRUNCATE audit_logs");
      }),
    ).rejects.toThrow(/append-only/);
  });
});
