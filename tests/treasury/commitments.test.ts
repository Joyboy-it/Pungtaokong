import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withTransaction } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import { ensureSystemChart } from "../helpers/chart";
import { FINANCE, fundPurpose } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const tag = () => randomUUID().slice(0, 8);
const ACTOR = randomUUID();

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "TreasuryError", code });
}

const commit = (tx: Parameters<typeof treasury.commit>[0], purposeId: string, amount: string, sourceId = randomUUID()) =>
  treasury.commit(tx, { purposeId, sourceType: "expense", sourceId, amount, actorId: ACTOR });

async function available(tx: Parameters<typeof treasury.listPurposes>[0], purposeId: string) {
  const checker: Actor = { id: randomUUID(), roles: ["checker"] };
  return (await treasury.listPurposes(tx, checker)).find((p) => p.id === purposeId)?.available;
}

describe("treasury commitments", () => {
  it("commit reduces available", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ก ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      await commit(tx, id, "30.00");
      expect(await available(tx, id)).toBe("70.00");
    });
  });

  it("commit beyond available gets PURPOSE_INSUFFICIENT and writes nothing", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ข ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      await commit(tx, id, "60.00");
      await expectCode(commit(tx, id, "60.00"), "PURPOSE_INSUFFICIENT");
      expect(await available(tx, id)).toBe("40.00");
    });
  });

  it("commit rejects the same source twice, bad amounts and unknown or inactive purposes", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ค ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      const sourceId = randomUUID();
      await commit(tx, id, "10.00", sourceId);
      await expectCode(commit(tx, id, "10.00", sourceId), "ALREADY_COMMITTED");
      await expectCode(commit(tx, id, "0.00"), "INVALID");
      await expectCode(commit(tx, id, "abc"), "INVALID");
      await expectCode(commit(tx, randomUUID(), "1.00"), "NOT_FOUND");

      const { id: inactive } = await treasury.createPurpose(tx, FINANCE, { name: `ง ${tag()}` });
      await treasury.deactivatePurpose(tx, FINANCE, inactive, "เลิก");
      await expectCode(commit(tx, inactive, "1.00"), "INACTIVE");
    });
  });

  it("release restores available and is a no-op for unknown sources", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `จ ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      const sourceId = randomUUID();
      await commit(tx, id, "80.00", sourceId);
      expect(await available(tx, id)).toBe("20.00");

      await treasury.release(tx, "expense", sourceId, ACTOR);
      expect(await available(tx, id)).toBe("100.00");

      await treasury.release(tx, "expense", sourceId, ACTOR);
      await treasury.release(tx, "expense", randomUUID(), ACTOR);
      expect(await available(tx, id)).toBe("100.00");
    });
  });

  it("assertCovers fails when other commitments leave too little", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ฉ ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      await commit(tx, id, "70.00");
      await treasury.assertCovers(tx, id, "30.00");
      await expectCode(treasury.assertCovers(tx, id, "30.01"), "PURPOSE_INSUFFICIENT");
    });
  });

  it("raw DELETE on purpose_commitments fails", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ช ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      await commit(tx, id, "10.00");
      await expect(tx.$executeRawUnsafe("DELETE FROM purpose_commitments")).rejects.toThrow(/cannot be deleted/);
    });
  });

  it("raw UPDATE of amount fails, and a release cannot be undone or repeated", async () => {
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ซ ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      const sourceId = randomUUID();
      await commit(tx, id, "10.00", sourceId);
      // statement ที่ล้มทำให้ transaction ใน Postgres ใช้ต่อไม่ได้ จึงตรวจทีละ transaction
      await expect(tx.$executeRawUnsafe("UPDATE purpose_commitments SET amount = 99")).rejects.toThrow(/released once/);
    });
    await withRollback(async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name: `ฌ ${tag()}` });
      await fundPurpose(tx, id, "100.00");
      const sourceId = randomUUID();
      await commit(tx, id, "10.00", sourceId);
      await treasury.release(tx, "expense", sourceId, ACTOR);
      await expect(tx.$executeRawUnsafe("UPDATE purpose_commitments SET released_at = NULL")).rejects.toThrow(/released once/);
    });
  });

  it("FK rejects a journal line with an unknown purpose", async () => {
    await withRollback(async (tx) => {
      await ensureSystemChart(tx);
      await expect(
        ledger.postEntry(
          tx,
          {
            sourceType: "test",
            sourceId: randomUUID(),
            occurredOn: "2026-11-01",
            lines: [
              { accountKey: "CASH", debit: "1.00", purposeId: randomUUID() },
              { accountKey: "OPENING_BALANCE_EQUITY", credit: "1.00" },
            ],
          },
          ACTOR,
        ),
      ).rejects.toThrow();
    });
  });

  // Review Focus 1: สอง transaction จริง ต้องผ่านได้แค่หนึ่ง ข้อมูลทดสอบ commit จริงจึงตั้งชื่อเฉพาะและปิดคืนท้ายเทส
  it("two concurrent transactions committing 60 each on a purpose with 100 → exactly one succeeds", async () => {
    const runTag = tag();
    const accountKey = `TEST_CONC_${runTag}`.toUpperCase();
    let purposeId = "";
    let financialAccountId = "";
    let fundingEntryId = "";
    const sources = [randomUUID(), randomUUID()];

    await withTransaction(async (tx) => {
      await ledger.createAccount(tx, { key: accountKey, code: `C${runTag}`, name: `ทดสอบพร้อมกัน ${runTag}`, type: "asset" }, ACTOR);
      financialAccountId = (await treasury.createFinancialAccount(tx, FINANCE, { name: `ทดสอบพร้อมกัน ${runTag}`, type: "cash" })).id;
      purposeId = (await treasury.createPurpose(tx, FINANCE, { name: `ทดสอบพร้อมกัน ${runTag}` })).id;
      const equityKey = `${accountKey}_EQ`;
      await ledger.createAccount(tx, { key: equityKey, code: `E${runTag}`, name: `ทดสอบพร้อมกัน ${runTag}`, type: "equity" }, ACTOR);
      fundingEntryId = (
        await ledger.postEntry(
          tx,
          {
            sourceType: "test",
            sourceId: randomUUID(),
            occurredOn: "2026-11-01",
            lines: [
              { accountKey, debit: "100.00", financialAccountId, purposeId },
              { accountKey: equityKey, credit: "100.00" },
            ],
          },
          ACTOR,
        )
      ).entryId;
    });

    const results = await Promise.allSettled(
      sources.map((sourceId) => withTransaction((tx) => commit(tx, purposeId, "60.00", sourceId))),
    );

    try {
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(failed.reason).toMatchObject({ name: "TreasuryError", code: "PURPOSE_INSUFFICIENT" });
    } finally {
      await withTransaction(async (tx) => {
        for (const sourceId of sources) await treasury.release(tx, "expense", sourceId, ACTOR);
        await ledger.reverseEntry(tx, { entryId: fundingEntryId, occurredOn: "2026-11-01", reason: "ล้างข้อมูลทดสอบ", actorId: ACTOR });
        await treasury.deactivatePurpose(tx, FINANCE, purposeId, "ล้างข้อมูลทดสอบ");
        await treasury.deactivateFinancialAccount(tx, FINANCE, financialAccountId, "ล้างข้อมูลทดสอบ");
        await ledger.deactivateAccount(tx, accountKey, ACTOR, "ล้างข้อมูลทดสอบ");
        await ledger.deactivateAccount(tx, `${accountKey}_EQ`, ACTOR, "ล้างข้อมูลทดสอบ");
      });
    }
  });
});
