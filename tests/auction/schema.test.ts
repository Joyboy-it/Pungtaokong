import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { ledger } from "@/modules/ledger";
import { ensureSystemChart } from "../helpers/chart";
import { disconnect, withRollback } from "../helpers/db";
import { newCashAccount } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const DAY = "2026-11-01";
const USER = randomUUID();

/** ผู้ประมูลแบบแถวดิบ (ทดสอบข้อบังคับของฐานข้อมูลโดยตรง ไม่ผ่านโมดูล) */
async function parties(tx: Tx) {
  const bidderId = randomUUID();
  const tag = randomUUID().slice(0, 8);
  await tx.$executeRaw`INSERT INTO parties (id, code, kind, name, created_by)
    VALUES (${bidderId}::uuid, ${`BID-T-${tag}`}, 'person', 'ผู้ประมูลทดสอบ', ${USER}::uuid)`;
  return { bidderId };
}

async function draftSale(tx: Tx) {
  const { bidderId } = await parties(tx);
  const saleId = randomUUID();
  await tx.$executeRaw`INSERT INTO auction_sales (id, kind, held_on, party_id, due_on, maker_id, settlement)
    VALUES (${saleId}::uuid, 'sale', ${DAY}::date, ${bidderId}::uuid, ${DAY}::date, ${USER}::uuid, 'installment')`;
  return saleId;
}

async function postedEntryId(tx: Tx): Promise<string> {
  await ensureSystemChart(tx);
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: "test",
      sourceId: randomUUID(),
      occurredOn: DAY,
      lines: [
        { accountKey: "CASH", debit: "100.00" },
        { accountKey: "AUCTION_RECEIVABLE", credit: "100.00" },
      ],
    },
    USER,
  );
  return entryId;
}

async function postedPayment(tx: Tx) {
  const saleId = await draftSale(tx);
  const accountId = await newCashAccount(tx);
  const entryId = await postedEntryId(tx);
  const paymentId = randomUUID();
  await tx.$executeRaw`INSERT INTO auction_payments (id, sale_id, amount, paid_on, method, financial_account_id, maker_id)
    VALUES (${paymentId}::uuid, ${saleId}::uuid, 100.00, ${DAY}::date, 'cash', ${accountId}::uuid, ${USER}::uuid)`;
  await tx.$executeRaw`UPDATE auction_payments
    SET doc_number = ${`RCT-T-${randomUUID().slice(0, 8)}`}, journal_entry_id = ${entryId}::uuid, posted_at = now()
    WHERE id = ${paymentId}::uuid`;
  return paymentId;
}

describe("auction schema rules", () => {
  it("lets a draft payment change but locks a posted one", async () => {
    await withRollback(async (tx) => {
      const saleId = await draftSale(tx);
      const paymentId = randomUUID();
      await tx.$executeRaw`INSERT INTO auction_payments (id, sale_id, maker_id)
        VALUES (${paymentId}::uuid, ${saleId}::uuid, ${USER}::uuid)`;
      await tx.$executeRaw`UPDATE auction_payments SET amount = 50.00, note = 'ร่าง' WHERE id = ${paymentId}::uuid`;
    });
    await expect(
      withRollback(async (tx) => {
        const paymentId = await postedPayment(tx);
        await tx.$executeRaw`UPDATE auction_payments SET note = 'แก้ทับ' WHERE id = ${paymentId}::uuid`;
      }),
    ).rejects.toThrow(/posted and cannot be changed/);
  });

  it("never deletes or truncates financial records", async () => {
    await expect(
      withRollback(async (tx) => {
        const paymentId = await postedPayment(tx);
        await tx.$executeRaw`DELETE FROM auction_payments WHERE id = ${paymentId}::uuid`;
      }),
    ).rejects.toThrow(/cannot be deleted/);
    for (const table of ["auction_sales", "auction_payments", "auction_write_offs"]) {
      await expect(
        withRollback(async (tx) => {
          await tx.$executeRawUnsafe(`TRUNCATE ${table} CASCADE`);
        }),
      ).rejects.toThrow(/cannot be deleted/);
    }
  });

  it("locks the items of a posted sale", async () => {
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`INSERT INTO auction_sale_items (id, sale_id, position, description, price)
          VALUES (gen_random_uuid(), ${saleId}::uuid, 0, 'แจกัน', 500.00)`;
        const entryId = await postedEntryId(tx);
        await tx.$executeRaw`UPDATE auction_sales
          SET doc_number = ${`SAL-T-${randomUUID().slice(0, 8)}`}, journal_entry_id = ${entryId}::uuid, posted_at = now()
          WHERE id = ${saleId}::uuid`;
        await tx.$executeRaw`UPDATE auction_sale_items SET price = 1.00 WHERE sale_id = ${saleId}::uuid`;
      }),
    ).rejects.toThrow(/items of a posted auction sale/);
  });

  it("keeps follow-up notes append-only", async () => {
    for (const statement of ["UPDATE auction_follow_ups SET note = 'x'", "DELETE FROM auction_follow_ups", "TRUNCATE auction_follow_ups"]) {
      await expect(
        withRollback(async (tx) => {
          const saleId = await draftSale(tx);
          await tx.$executeRaw`INSERT INTO auction_follow_ups (id, sale_id, note, created_by)
            VALUES (gen_random_uuid(), ${saleId}::uuid, 'โทรแล้วนัดสิ้นเดือน', ${USER}::uuid)`;
          await tx.$executeRawUnsafe(statement);
        }),
      ).rejects.toThrow(/append-only/);
    }
  });

  it("rejects amounts that are not positive", async () => {
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`INSERT INTO auction_payments (id, sale_id, amount, maker_id)
          VALUES (gen_random_uuid(), ${saleId}::uuid, 0, ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_payments_values_check/);
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`INSERT INTO auction_sale_items (id, sale_id, position, description, price)
          VALUES (gen_random_uuid(), ${saleId}::uuid, 0, 'ของ', -1.00)`;
      }),
    ).rejects.toThrow(/auction_sale_items_price_check/);
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`INSERT INTO auction_write_offs (id, sale_id, amount, reason, maker_id)
          VALUES (gen_random_uuid(), ${saleId}::uuid, 0, 'ติดต่อไม่ได้', ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_write_offs_values_check/);
  });

  it("requires an auction date for a sale and an opening date and amount for an opening sale", async () => {
    await expect(
      withRollback(async (tx) => {
        const { bidderId } = await parties(tx);
        await tx.$executeRaw`INSERT INTO auction_sales (id, kind, party_id, due_on, maker_id)
          VALUES (gen_random_uuid(), 'sale', ${bidderId}::uuid, ${DAY}::date, ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_sales_values_check/);
    await expect(
      withRollback(async (tx) => {
        const { bidderId } = await parties(tx);
        await tx.$executeRaw`INSERT INTO auction_sales (id, kind, party_id, due_on, maker_id)
          VALUES (gen_random_uuid(), 'opening', ${bidderId}::uuid, ${DAY}::date, ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_sales_values_check/);
    await expect(
      withRollback(async (tx) => {
        const { bidderId } = await parties(tx);
        await tx.$executeRaw`INSERT INTO auction_sales (id, kind, held_on, party_id, as_of, opening_amount, due_on, maker_id)
          VALUES (gen_random_uuid(), 'opening', ${DAY}::date, ${bidderId}::uuid, ${DAY}::date, 1200.00, ${DAY}::date, ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_sales_values_check/);
    await withRollback(async (tx) => {
      const { bidderId } = await parties(tx);
      await tx.$executeRaw`INSERT INTO auction_sales (id, kind, party_id, as_of, opening_amount, due_on, maker_id)
        VALUES (gen_random_uuid(), 'opening', ${bidderId}::uuid, ${DAY}::date, 1200.00, ${DAY}::date, ${USER}::uuid)`;
    });
  });

  it("rejects a sale without a settlement, a zero quantity, and a duplicate product code", async () => {
    await expect(
      withRollback(async (tx) => {
        const { bidderId } = await parties(tx);
        await tx.$executeRaw`INSERT INTO auction_sales (id, kind, held_on, party_id, due_on, maker_id)
          VALUES (gen_random_uuid(), 'sale', ${DAY}::date, ${bidderId}::uuid, ${DAY}::date, ${USER}::uuid)`;
      }),
    ).rejects.toThrow(/auction_sales_values_check/);
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`INSERT INTO auction_sale_items (id, sale_id, position, description, price, quantity)
          VALUES (gen_random_uuid(), ${saleId}::uuid, 0, 'ของ', 10.00, 0)`;
      }),
    ).rejects.toThrow(/auction_sale_items_quantity_check/);
    await expect(
      withRollback(async (tx) => {
        const code = `P-${randomUUID().slice(0, 8)}`;
        const insert = async () => {
          await tx.$executeRaw`INSERT INTO auction_products (id, code, name, sale_price, created_by)
            VALUES (gen_random_uuid(), ${code}, 'แจกัน', 0, ${USER}::uuid)`;
        };
        await insert();
        await insert();
      }),
    ).rejects.toThrow(/auction_products_code_key/);
  });

  it("keeps an existing sale line at quantity 1 and cost 0 when those columns were not set", async () => {
    await withRollback(async (tx) => {
      const saleId = await draftSale(tx);
      await tx.$executeRaw`INSERT INTO auction_sale_items (id, sale_id, position, description, price)
        VALUES (gen_random_uuid(), ${saleId}::uuid, 0, 'ของเดิม', 10.00)`;
      const rows = await tx.$queryRaw<{ quantity: number; cost: string }[]>`
        SELECT quantity, cost::text AS cost FROM auction_sale_items WHERE sale_id = ${saleId}::uuid`;
      expect(rows).toEqual([{ quantity: 1, cost: "0.00" }]);
    });
  });

  it("only allows cash or transfer, and has no cheque tables or columns", async () => {
    await withRollback(async (tx) => {
      const tables = await tx.$queryRaw<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name IN ('cheques', 'cheque_clearings')`;
      expect(tables).toEqual([]);
      const columns = await tx.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN ('auction_payments', 'donations', 'expenses')
          AND column_name LIKE 'cheque%'`;
      expect(columns).toEqual([]);
    });
    for (const method of ["credit_card", "cheque"]) {
      await expect(
        withRollback(async (tx) => {
          const saleId = await draftSale(tx);
          await tx.$executeRaw`INSERT INTO auction_payments (id, sale_id, method, maker_id)
            VALUES (gen_random_uuid(), ${saleId}::uuid, ${method}, ${USER}::uuid)`;
        }),
      ).rejects.toThrow(/auction_payments_values_check/);
    }
  });

  it("lets an unused party be deleted, blocks a party that a sale uses, and never truncates the registry", async () => {
    await withRollback(async (tx) => {
      const { bidderId } = await parties(tx);
      await tx.$executeRaw`UPDATE parties SET name = 'ผู้ประมูลที่ลบข้อมูลแล้ว', phone = NULL, anonymized_at = now() WHERE id = ${bidderId}::uuid`;
      const spare = randomUUID();
      await tx.$executeRaw`INSERT INTO parties (id, code, kind, name, created_by)
        VALUES (${spare}::uuid, ${`PTY-T-${spare.slice(0, 8)}`}, 'person', 'ยังไม่ถูกใช้', ${USER}::uuid)`;
      await tx.$executeRaw`DELETE FROM parties WHERE id = ${spare}::uuid`;
    });
    await expect(
      withRollback(async (tx) => {
        const saleId = await draftSale(tx);
        await tx.$executeRaw`DELETE FROM parties WHERE id = (SELECT party_id FROM auction_sales WHERE id = ${saleId}::uuid)`;
      }),
    ).rejects.toThrow(/parties|foreign key|restrict/i);
    await expect(
      withRollback(async (tx) => {
        await parties(tx);
        await tx.$executeRawUnsafe("TRUNCATE parties CASCADE");
      }),
    ).rejects.toThrow(/cannot be deleted/);
  });
});
