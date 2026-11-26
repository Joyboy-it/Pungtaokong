import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { list as listAudit } from "@/modules/audit";
import { LedgerError, ledger } from "@/modules/ledger";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import { FINANCE, newCashAccount } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const ACTOR = randomUUID();

const newPurpose = async (tx: Tx) => (await treasury.createPurpose(tx, FINANCE, { name: `ทดสอบ ${randomUUID().slice(0, 8)}` })).id;
const DAY = "2026-11-26";

/** สร้างผังบัญชีทดสอบในธุรกรรมที่จะถูกย้อนกลับ ใช้คีย์สุ่มเพื่อไม่ชนข้อมูลจริง */
async function chart(tx: Tx) {
  const tag = randomUUID().slice(0, 8);
  const keys = {
    receivable: `AUCTION_RECEIVABLE_${tag}`,
    revenue: `AUCTION_REVENUE_${tag}`,
    cash: `CASH_${tag}`,
  };
  await ledger.createAccount(tx, { key: keys.receivable, code: `1${tag}`, name: "ลูกหนี้ประมูล", type: "asset" }, ACTOR);
  await ledger.createAccount(tx, { key: keys.revenue, code: `4${tag}`, name: "รายได้ประมูล", type: "revenue" }, ACTOR);
  await ledger.createAccount(tx, { key: keys.cash, code: `2${tag}`, name: "เงินสด", type: "asset" }, ACTOR);
  return keys;
}

const post = (tx: Tx, lines: Parameters<typeof ledger.postEntry>[1]["lines"], sourceId = randomUUID()) =>
  ledger.postEntry(tx, { sourceType: "test", sourceId, occurredOn: DAY, lines }, ACTOR);

async function expectLedgerError(promise: Promise<unknown>, code: LedgerError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(LedgerError);
  expect((error as LedgerError).code).toBe(code);
}

describe("ledger.postEntry and balanceOf", () => {
  it("records the DOC.MD auction example and nets the receivable to zero", async () => {
    await withRollback(async (tx) => {
      const k = await chart(tx);
      await post(tx, [
        { accountKey: k.receivable, debit: "50000.00" },
        { accountKey: k.revenue, credit: "50000.00" },
      ]);
      await post(tx, [
        { accountKey: k.cash, debit: "30000.00" },
        { accountKey: k.receivable, credit: "30000.00" },
      ]);
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.receivable }))).toBe("20000.00");
      await post(tx, [
        { accountKey: k.cash, debit: "20000.00" },
        { accountKey: k.receivable, credit: "20000.00" },
      ]);
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.receivable }))).toBe("0.00");
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.cash }))).toBe("50000.00");
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.revenue }))).toBe("-50000.00");
    });
  });

  it("rejects an unbalanced entry with UNBALANCED", async () => {
    await withRollback(async (tx) => {
      const k = await chart(tx);
      await expectLedgerError(
        post(tx, [
          { accountKey: k.cash, debit: "100.00" },
          { accountKey: k.revenue, credit: "99.99" },
        ]),
        "UNBALANCED",
      );
    });
  });

  it("rejects malformed lines with LINE_INVALID", async () => {
    await withRollback(async (tx) => {
      const k = await chart(tx);
      const good = { accountKey: k.revenue, credit: "10.00" };
      const bad = [
        { accountKey: k.cash, debit: "10.00", credit: "10.00" },
        { accountKey: k.cash },
        { accountKey: k.cash, debit: "0.00" },
        { accountKey: k.cash, debit: "10.005" },
        { accountKey: k.cash, debit: "-10.00" },
      ];
      for (const line of bad) {
        await expectLedgerError(post(tx, [line, good]), "LINE_INVALID");
      }
      await expectLedgerError(post(tx, [{ accountKey: k.cash, debit: "10.00" }]), "LINE_INVALID");
    });
  });

  it("rejects unknown and inactive accounts", async () => {
    await withRollback(async (tx) => {
      const k = await chart(tx);
      await expectLedgerError(
        post(tx, [
          { accountKey: `NOPE_${randomUUID()}`, debit: "5.00" },
          { accountKey: k.revenue, credit: "5.00" },
        ]),
        "ACCOUNT_NOT_FOUND",
      );
      await ledger.deactivateAccount(tx, k.cash, ACTOR, "เลิกใช้");
      await expectLedgerError(
        post(tx, [
          { accountKey: k.cash, debit: "5.00" },
          { accountKey: k.revenue, credit: "5.00" },
        ]),
        "ACCOUNT_INACTIVE",
      );
    });
  });

  it("balanceOf filters by purpose (null = general), financial account and date", async () => {
    await withRollback(async (tx) => {
      const k = await chart(tx);
      const purpose = await newPurpose(tx);
      const bank = await newCashAccount(tx, "bank");
      const entry = (occurredOn: string, line: { purposeId?: string; financialAccountId?: string }, amount: string) =>
        ledger.postEntry(
          tx,
          {
            sourceType: "test",
            sourceId: randomUUID(),
            occurredOn,
            lines: [
              { accountKey: k.cash, debit: amount, ...line },
              { accountKey: k.revenue, credit: amount },
            ],
          },
          ACTOR,
        );
      await entry("2026-01-10", {}, "100.00");
      await entry("2026-02-10", { purposeId: purpose }, "40.00");
      await entry("2026-03-10", { purposeId: purpose, financialAccountId: bank }, "10.00");

      const cash = { accountKey: k.cash };
      expect(toDb(await ledger.balanceOf(tx, cash))).toBe("150.00");
      expect(toDb(await ledger.balanceOf(tx, { ...cash, purposeId: null }))).toBe("100.00");
      expect(toDb(await ledger.balanceOf(tx, { ...cash, purposeId: purpose }))).toBe("50.00");
      expect(toDb(await ledger.balanceOf(tx, { ...cash, financialAccountId: bank }))).toBe("10.00");
      expect(toDb(await ledger.balanceOf(tx, { ...cash, asOf: "2026-02-28" }))).toBe("140.00");
    });
  });
});

describe("ledger.reverseEntry", () => {
  async function postedEntry(tx: Tx) {
    const k = await chart(tx);
    const purpose = await newPurpose(tx);
    const { entryId } = await post(tx, [
      { accountKey: k.cash, debit: "250.00", purposeId: purpose },
      { accountKey: k.revenue, credit: "250.00" },
    ]);
    return { k, entryId, purpose };
  }

  it("negates every line and nets the balance to zero", async () => {
    await withRollback(async (tx) => {
      const { k, entryId, purpose } = await postedEntry(tx);
      const { entryId: reversalId } = await ledger.reverseEntry(tx, {
        entryId,
        occurredOn: DAY,
        reason: "บันทึกผิดบัญชี",
        actorId: ACTOR,
      });
      expect(reversalId).not.toBe(entryId);
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.cash }))).toBe("0.00");
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.revenue }))).toBe("0.00");
      expect(toDb(await ledger.balanceOf(tx, { accountKey: k.cash, purposeId: purpose }))).toBe("0.00");
    });
  });

  it("requires a reason", async () => {
    await withRollback(async (tx) => {
      const { entryId } = await postedEntry(tx);
      await expectLedgerError(
        ledger.reverseEntry(tx, { entryId, occurredOn: DAY, reason: "  ", actorId: ACTOR }),
        "REASON_REQUIRED",
      );
    });
  });

  it("reversing twice fails with ALREADY_REVERSED", async () => {
    await withRollback(async (tx) => {
      const { entryId } = await postedEntry(tx);
      await ledger.reverseEntry(tx, { entryId, occurredOn: DAY, reason: "ผิด", actorId: ACTOR });
      await expectLedgerError(
        ledger.reverseEntry(tx, { entryId, occurredOn: DAY, reason: "ผิดอีก", actorId: ACTOR }),
        "ALREADY_REVERSED",
      );
    });
  });

  it("reversing a reversal fails with CANNOT_REVERSE_REVERSAL", async () => {
    await withRollback(async (tx) => {
      const { entryId } = await postedEntry(tx);
      const { entryId: reversalId } = await ledger.reverseEntry(tx, {
        entryId,
        occurredOn: DAY,
        reason: "ผิด",
        actorId: ACTOR,
      });
      await expectLedgerError(
        ledger.reverseEntry(tx, { entryId: reversalId, occurredOn: DAY, reason: "ย้อนกลับ", actorId: ACTOR }),
        "CANNOT_REVERSE_REVERSAL",
      );
    });
  });

  it("reversing an unknown entry fails with NOT_FOUND", async () => {
    await withRollback(async (tx) => {
      await expectLedgerError(
        ledger.reverseEntry(tx, { entryId: randomUUID(), occurredOn: DAY, reason: "x", actorId: ACTOR }),
        "NOT_FOUND",
      );
    });
  });

  it("writes an audit row for the reversal with its reason", async () => {
    await withRollback(async (tx) => {
      const { entryId } = await postedEntry(tx);
      const { entryId: reversalId } = await ledger.reverseEntry(tx, {
        entryId,
        occurredOn: DAY,
        reason: "ทดสอบเหตุผล",
        actorId: ACTOR,
      });
      const rows = await listAudit(tx, { entityType: "journal_entry", entityId: reversalId });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "reverse", reason: "ทดสอบเหตุผล", actorId: ACTOR });
    });
  });
});

describe("ledger accounts", () => {
  it("createAccount and deactivateAccount are audited", async () => {
    await withRollback(async (tx) => {
      const tag = randomUUID().slice(0, 8);
      const key = `TEST_${tag}`;
      const { id } = await ledger.createAccount(tx, { key, code: `9${tag}`, name: "ทดสอบ", type: "expense" }, ACTOR);
      await ledger.deactivateAccount(tx, key, ACTOR, "เลิกใช้");
      const rows = await listAudit(tx, { entityType: "account", entityId: id });
      expect(rows.map((row) => row.action)).toEqual(["create", "deactivate"]);
      expect(rows[1].reason).toBe("เลิกใช้");
    });
  });

  it("deactivating an account needs a reason", async () => {
    await withRollback(async (tx) => {
      const tag = randomUUID().slice(0, 8);
      const key = `REASON_${tag}`;
      await ledger.createAccount(tx, { key, code: `6${tag}`, name: "ทดสอบ", type: "asset" }, ACTOR);
      await expectLedgerError(ledger.deactivateAccount(tx, key, ACTOR, "   "), "REASON_REQUIRED");
    });
  });

  it("listAccounts is ordered by code and filters by type and activeOnly", async () => {
    await withRollback(async (tx) => {
      const tag = randomUUID().slice(0, 6);
      const make = (key: string, code: string, type: "asset" | "expense") =>
        ledger.createAccount(tx, { key: `LST_${tag}_${key}`, code: `${code}${tag}`, name: key, type }, ACTOR);
      await make("B", "9B", "expense");
      await make("A", "9A", "asset");
      await make("C", "9C", "expense");
      await ledger.deactivateAccount(tx, `LST_${tag}_C`, ACTOR, "เลิกใช้");

      const mine = (rows: { key: string }[]) => rows.map((row) => row.key.replace(`LST_${tag}_`, "")).filter((k) => /^[ABC]$/.test(k));
      expect(mine(await ledger.listAccounts(tx))).toEqual(["A", "B", "C"]);
      expect(mine(await ledger.listAccounts(tx, { type: "expense" }))).toEqual(["B", "C"]);
      expect(mine(await ledger.listAccounts(tx, { type: "expense", activeOnly: true }))).toEqual(["B"]);

      const row = (await ledger.listAccounts(tx, { type: "asset" })).find((r) => r.key === `LST_${tag}_A`);
      expect(row).toMatchObject({ code: `9A${tag}`, name: "A", type: "asset", active: true });
    });
  });

  it("findAccount returns the account by key and null when unknown", async () => {
    await withRollback(async (tx) => {
      const tag = randomUUID().slice(0, 8);
      const key = `FIND_${tag}`;
      const { id } = await ledger.createAccount(tx, { key, code: `8${tag}`, name: "ทดสอบ", type: "asset" }, ACTOR);
      expect(await ledger.findAccount(tx, key)).toEqual({ id, key, type: "asset", active: true });
      expect(await ledger.findAccount(tx, `NOPE_${randomUUID()}`)).toBeNull();
    });
  });

  it("deactivating an unknown account fails with ACCOUNT_NOT_FOUND", async () => {
    await withRollback(async (tx) => {
      await expectLedgerError(
        ledger.deactivateAccount(tx, `NOPE_${randomUUID()}`, ACTOR, "x"),
        "ACCOUNT_NOT_FOUND",
      );
    });
  });
});

describe("database-level protection (ADR-0002)", () => {
  async function rawEntry(tx: Tx, lines: { debit: string; credit: string }[]) {
    const k = await chart(tx);
    const entryId = randomUUID();
    await tx.$executeRawUnsafe(
      `INSERT INTO journal_entries (id, source_type, source_id, occurred_on) VALUES ('${entryId}', 'raw', 'raw', '${DAY}')`,
    );
    for (const line of lines) {
      await tx.$executeRawUnsafe(
        `INSERT INTO journal_lines (id, entry_id, account_id, debit, credit)
         SELECT gen_random_uuid(), '${entryId}', id, ${line.debit}, ${line.credit} FROM accounts WHERE key = '${k.cash}'`,
      );
    }
    return entryId;
  }

  it("rejects an unbalanced entry inserted with raw SQL", async () => {
    await expect(
      withRollback(async (tx) => {
        await rawEntry(tx, [
          { debit: "10", credit: "0" },
          { debit: "0", credit: "9" },
        ]);
        await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      }),
    ).rejects.toThrow(/balanced/i);
  });

  it("accepts a balanced entry inserted with raw SQL", async () => {
    await withRollback(async (tx) => {
      await rawEntry(tx, [
        { debit: "10", credit: "0" },
        { debit: "0", credit: "10" },
      ]);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
    });
  });

  it("rejects a line with both debit and credit", async () => {
    await expect(
      withRollback(async (tx) => {
        await rawEntry(tx, [{ debit: "5", credit: "5" }]);
      }),
    ).rejects.toThrow();
  });

  it("rejects adding lines to an entry posted in an earlier transaction", async () => {
    await expect(
      withRollback(async (tx) => {
        const k = await chart(tx);
        const entryId = randomUUID();
        // entry ที่โพสต์ไปแล้วเมื่อวาน (จำลองธุรกรรมก่อนหน้า)
        await tx.$executeRawUnsafe(
          `INSERT INTO journal_entries (id, source_type, source_id, occurred_on, posted_at)
           VALUES ('${entryId}', 'raw', 'raw', '${DAY}', now() - interval '1 day')`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO journal_lines (id, entry_id, account_id, debit, credit)
           SELECT gen_random_uuid(), '${entryId}', id, 1, 0 FROM accounts WHERE key = '${k.cash}'`,
        );
      }),
    ).rejects.toThrow(/immutable/);
  });

  it("rejects TRUNCATE on journal_lines", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe("TRUNCATE journal_lines");
      }),
    ).rejects.toThrow(/immutable/);
  });

  it("rejects UPDATE and DELETE on journal_lines", async () => {
    for (const statement of ["UPDATE journal_lines SET debit = debit", "DELETE FROM journal_lines"]) {
      await expect(
        withRollback(async (tx) => {
          const k = await chart(tx);
          await post(tx, [
            { accountKey: k.cash, debit: "1.00" },
            { accountKey: k.revenue, credit: "1.00" },
          ]);
          await tx.$executeRawUnsafe(statement);
        }),
      ).rejects.toThrow(/immutable/);
    }
  });

  it("rejects UPDATE and DELETE on journal_entries", async () => {
    for (const statement of ["UPDATE journal_entries SET memo = 'tamper'", "DELETE FROM journal_entries"]) {
      await expect(
        withRollback(async (tx) => {
          const k = await chart(tx);
          await post(tx, [
            { accountKey: k.cash, debit: "1.00" },
            { accountKey: k.revenue, credit: "1.00" },
          ]);
          await tx.$executeRawUnsafe(statement);
        }),
      ).rejects.toThrow(/immutable/);
    }
  });

  it("rejects TRUNCATE on journal_entries", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe("TRUNCATE journal_entries CASCADE");
      }),
    ).rejects.toThrow(/immutable/);
  });

  it("allows only one reversal per entry at the database level", async () => {
    await expect(
      withRollback(async (tx) => {
        const k = await chart(tx);
        const { entryId } = await post(tx, [
          { accountKey: k.cash, debit: "1.00" },
          { accountKey: k.revenue, credit: "1.00" },
        ]);
        for (let i = 0; i < 2; i++) {
          await tx.$executeRawUnsafe(
            `INSERT INTO journal_entries (id, source_type, source_id, occurred_on, reverses_id)
             VALUES (gen_random_uuid(), 'raw', 'raw', '${DAY}', '${entryId}')`,
          );
        }
      }),
    ).rejects.toThrow();
  });
});
