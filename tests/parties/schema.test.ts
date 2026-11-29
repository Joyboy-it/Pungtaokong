import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const DAY = "2026-11-01";
const USER = randomUUID();

describe("party registry schema", () => {
  it("copies bidders and donors without merging ids, and fails if those ids collide", () => {
    const sql = readFileSync("prisma/migrations/20261128100000_parties/migration.sql", "utf8");
    expect(sql).toContain('FROM "bidders"');
    expect(sql).toContain('FROM "donors"');
    expect(sql).toContain("bidder and donor ids collide");
    expect(sql).not.toMatch(/JOIN[\s\S]{0,80}name/i);
  });

  it("keeps two people who share a name, and refuses to delete a person a sale still uses", async () => {
    await withRollback(async (tx) => {
      const first = randomUUID();
      const second = randomUUID();
      await tx.$executeRaw`INSERT INTO parties (id, code, kind, name, created_by)
        VALUES (${first}::uuid, ${`PTY-A-${first.slice(0, 8)}`}, 'person', 'ชื่อเดียวกัน', ${USER}::uuid)`;
      await tx.$executeRaw`INSERT INTO parties (id, code, kind, name, created_by)
        VALUES (${second}::uuid, ${`PTY-B-${second.slice(0, 8)}`}, 'person', 'ชื่อเดียวกัน', ${USER}::uuid)`;
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM parties WHERE name = 'ชื่อเดียวกัน' AND id IN (${first}::uuid, ${second}::uuid)`;
      expect(rows).toHaveLength(2);

      const saleId = randomUUID();
      const eventId = randomUUID();
      await tx.$executeRaw`INSERT INTO auction_events (id, doc_number, name, held_on, created_by)
        VALUES (${eventId}::uuid, ${`AUC-T-${first.slice(0, 8)}`}, 'รอบ', ${DAY}::date, ${USER}::uuid)`;
      await tx.$executeRaw`INSERT INTO auction_sales (id, kind, event_id, party_id, due_on, maker_id, settlement)
        VALUES (${saleId}::uuid, 'sale', ${eventId}::uuid, ${first}::uuid, ${DAY}::date, ${USER}::uuid, 'installment')`;
      const linked = await tx.$queryRaw<{ party_id: string }[]>`SELECT party_id::text AS party_id FROM auction_sales WHERE id = ${saleId}::uuid`;
      expect(linked[0]?.party_id).toBe(first);
    });

    await expect(
      withRollback(async (tx) => {
        const id = randomUUID();
        const saleId = randomUUID();
        await tx.$executeRaw`INSERT INTO parties (id, code, kind, name, created_by)
          VALUES (${id}::uuid, ${`PTY-U-${id.slice(0, 8)}`}, 'person', 'ถูกใช้แล้ว', ${USER}::uuid)`;
        const eventId = randomUUID();
        await tx.$executeRaw`INSERT INTO auction_events (id, doc_number, name, held_on, created_by)
          VALUES (${eventId}::uuid, ${`AUC-U-${id.slice(0, 8)}`}, 'รอบ', ${DAY}::date, ${USER}::uuid)`;
        await tx.$executeRaw`INSERT INTO auction_sales (id, kind, event_id, party_id, due_on, maker_id, settlement)
          VALUES (${saleId}::uuid, 'sale', ${eventId}::uuid, ${id}::uuid, ${DAY}::date, ${USER}::uuid, 'installment')`;
        await tx.$executeRaw`DELETE FROM parties WHERE id = ${id}::uuid`;
      }),
    ).rejects.toThrow(/foreign key|restrict/i);
  });
});
