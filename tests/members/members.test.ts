import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { MemberError, members } from "@/modules/members";
import type { MemberErrorCode } from "@/modules/members";
import { reversals } from "@/modules/reversals";
import { entryLines } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, maker, pdf, tempDocumentStorage, today, world } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const fails = async (promise: Promise<unknown>, code: MemberErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(MemberError);
  expect((error as MemberError).code).toBe(code);
};

async function ready(tx: Tx) {
  const w = await world(tx);
  const by = maker();
  const { id: memberId } = await members.create(tx, by, { name: "คุณสมหญิง รักดี", phone: "0890000000" });
  return { w, by, memberId };
}

async function draftSale(tx: Tx, by: ReturnType<typeof maker>, o: { memberId: string; code: string; amount?: string }) {
  const { id } = await members.sales.createDraft(tx, by);
  await members.sales.saveDraft(tx, by, id, { memberId: o.memberId, code: o.code, amount: o.amount ?? "5000.00", method: "cash" });
  return id;
}

async function postedSale(tx: Tx, by: ReturnType<typeof maker>, o: { memberId: string; code: string; amount?: string }) {
  const id = await draftSale(tx, by, o);
  await members.sales.act(tx, by, id, "submit");
  await members.sales.act(tx, checker(), id, "review");
  return id;
}

async function reverse(tx: Tx, by: ReturnType<typeof maker>, saleId: string) {
  const { reversalId } = await members.sales.requestReversal(tx, by, saleId, "ขายผิดรหัส");
  await reversals.act(tx, checker(), reversalId, "review");
  await reversals.act(tx, by, reversalId, "post");
}

describe("members registry", () => {
  it("registers a member, changes details, and only a maker may do so", () =>
    withRollback(async (tx) => {
      const by = maker();
      const { id } = await members.create(tx, by, { name: "  คุณสมชาย  ", phone: "0812345678", note: "มาจากงานบุญ" });
      expect(await members.get(tx, by, id)).toMatchObject({ name: "คุณสมชาย", phone: "0812345678", code: null, hasPhoto: false });
      await members.update(tx, by, id, { name: "คุณสมชาย ใจดี", phone: "" });
      expect(await members.get(tx, by, id)).toMatchObject({ name: "คุณสมชาย ใจดี", phone: null });
      await fails(members.create(tx, by, { name: "   " }), "INCOMPLETE");
      await expect(members.create(tx, checker(), { name: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await fails(members.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
    }));

  it("keeps personal values out of the audit log", () =>
    withRollback(async (tx) => {
      const by = maker();
      const { id } = await members.create(tx, by, { name: "ชื่อลับมาก", phone: "0899999999" });
      const rows = await tx.auditLog.findMany({ where: { entityType: "member", entityId: id } });
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toContain("ชื่อลับมาก");
      expect(JSON.stringify(rows)).not.toContain("0899999999");
    }));

  it("deletes a member who has never been used, but not one with a sale draft", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const { id: unused } = await members.create(tx, by, { name: "ยังไม่เคยซื้อ" });
      await members.remove(tx, by, unused);
      await fails(members.get(tx, by, unused), "NOT_FOUND");
      await draftSale(tx, by, { memberId, code: "7" });
      await fails(members.remove(tx, by, memberId), "MEMBER_IN_USE");
    }));
});

describe("member codes", () => {
  it("drops leading zeros, allows gaps, and refuses a duplicate or a malformed code", () =>
    withRollback(async (tx) => {
      const by = maker();
      await members.codes.create(tx, by, { code: "0099" });
      await members.codes.create(tx, by, { code: "8888" });
      await fails(members.codes.create(tx, by, { code: "99" }), "CODE_TAKEN");
      await fails(members.codes.create(tx, by, { code: "0" }), "CODE_INVALID");
      await fails(members.codes.create(tx, by, { code: "12ก" }), "CODE_INVALID");
      await fails(members.codes.create(tx, by, { code: "123456789" }), "CODE_INVALID");
      const listed = await members.codes.list(tx, by, { q: "99" });
      expect(listed.rows.map((r) => r.code)).toEqual(["99"]);
      expect(listed.rows.every((r) => r.status === "available")).toBe(true);
    }));

  it("lets only a finance administrator lock or unlock, and refuses to sell a locked code", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const { id: codeId } = await members.codes.create(tx, by, { code: "168" });
      await expect(members.codes.setLocked(tx, by, codeId, { locked: true, note: "ประมูลงานบุญ" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await members.codes.setLocked(tx, FINANCE, codeId, { locked: true, note: "ประมูลงานบุญ" });
      expect((await members.codes.list(tx, by, { status: "locked" })).rows.map((r) => r.code)).toEqual(["168"]);

      const { id } = await members.sales.createDraft(tx, by);
      await fails(members.sales.saveDraft(tx, by, id, { memberId, code: "168" }), "CODE_LOCKED");

      await members.codes.setLocked(tx, FINANCE, codeId, { locked: false });
      await members.sales.saveDraft(tx, by, id, { memberId, code: "168", amount: "1000.00", method: "cash" });
      expect((await members.sales.get(tx, by, id)).codeText).toBe("168");
    }));
});

describe("selling a member code", () => {
  it("posts a cash sale as member-code revenue and the member now holds the code", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const id = await draftSale(tx, by, { memberId, code: "8888", amount: "5000.50" });
      await members.sales.act(tx, by, id, "submit");
      const posted = await members.sales.act(tx, checker(), id, "review");
      expect(posted.docNumber).toMatch(/^MEM-\d{4}-\d{4}$/);

      const row = await members.sales.get(tx, by, id);
      expect(row).toMatchObject({
        status: "posted",
        memberName: "คุณสมหญิง รักดี",
        codeText: "8888",
        amount: "5000.50",
        receivedOn: today(),
        reversed: false,
      });
      expect(await entryLines(tx, row.journalEntryId as string)).toEqual([
        { key: "CASH", debit: "5000.50", credit: "0.00" },
        { key: "MEMBER_CODE_REVENUE", debit: "0.00", credit: "5000.50" },
      ]);

      expect(await members.get(tx, by, memberId)).toMatchObject({ code: "8888" });
      const code = (await members.codes.list(tx, by, { q: "8888" })).rows[0];
      expect(code).toMatchObject({ code: "8888", status: "sold", memberId, memberName: "คุณสมหญิง รักดี" });
    }));

  it("requires a transfer slip and a bank account for a transfer", () =>
    withRollback(async (tx) => {
      const { by, w, memberId } = await ready(tx);
      const { id } = await members.sales.createDraft(tx, by);
      await members.sales.saveDraft(tx, by, id, {
        memberId,
        code: "555",
        amount: "300.00",
        method: "transfer",
        financialAccountId: w.bankAccountId,
      });
      await fails(members.sales.act(tx, by, id, "submit"), "PAYMENT_PROOF_REQUIRED");
      await members.sales.attachProof(tx, by, id, { name: "สลิป.pdf", bytes: pdf() });
      expect((await members.sales.act(tx, by, id, "submit")).status).toBe("pending_review");
      const posted = await members.sales.act(tx, checker(), id, "review");
      expect(posted.status).toBe("posted");
      const lines = await entryLines(tx, (await members.sales.get(tx, by, id)).journalEntryId as string);
      expect(lines.map((l) => l.key)).toContain("MEMBER_CODE_REVENUE");
    }));

  it("refuses an incomplete submit, and the same person acting as maker and checker", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const { id } = await members.sales.createDraft(tx, by);
      await fails(members.sales.act(tx, by, id, "submit"), "INCOMPLETE");
      await members.sales.saveDraft(tx, by, id, { memberId, code: "11", amount: "100.00", method: "cash" });
      await members.sales.act(tx, by, id, "submit");
      await expect(members.sales.act(tx, by, id, "review")).rejects.toMatchObject({ code: "NOT_PERMITTED" });
      const both = { ...by, roles: ["maker", "checker"] as typeof by.roles };
      await expect(members.sales.act(tx, both, id, "review")).rejects.toMatchObject({ code: "SAME_AS_MAKER" });
      await fails(members.sales.get(tx, maker(), id), "NOT_FOUND");
    }));

  it("refuses a code that is already sold, or a member who already has a code", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      await postedSale(tx, by, { memberId, code: "9" });
      const { id: other } = await members.create(tx, by, { name: "คุณสมศรี" });

      const { id: draft } = await members.sales.createDraft(tx, by);
      await fails(members.sales.saveDraft(tx, by, draft, { memberId: other, code: "9" }), "CODE_TAKEN");
      await fails(members.sales.saveDraft(tx, by, draft, { memberId, code: "10" }), "MEMBER_HAS_CODE");
      await members.sales.saveDraft(tx, by, draft, { memberId: other, code: "10" });
    }));

  it("lets only the first of two drafts for the same code post", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const { id: other } = await members.create(tx, by, { name: "คุณสมศรี" });
      const first = await draftSale(tx, by, { memberId, code: "777" });
      const second = await draftSale(tx, by, { memberId: other, code: "777" });
      await members.sales.act(tx, by, first, "submit");
      await members.sales.act(tx, by, second, "submit");
      await members.sales.act(tx, checker(), first, "review");
      await fails(members.sales.act(tx, checker(), second, "review"), "CODE_TAKEN");
      expect((await members.sales.get(tx, by, second)).status).toBe("pending_review");
    }));

  it("frees the code after a reversal, so it can be sold again and the member can buy another", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const first = await postedSale(tx, by, { memberId, code: "6" });
      await reverse(tx, by, first);

      expect((await members.sales.get(tx, by, first)).reversed).toBe(true);
      expect(await members.get(tx, by, memberId)).toMatchObject({ code: null });
      expect((await members.codes.list(tx, by, { q: "6" })).rows[0]).toMatchObject({ status: "available", memberId: null });

      const { id: other } = await members.create(tx, by, { name: "คุณสมศรี" });
      await postedSale(tx, by, { memberId: other, code: "6" });
      await postedSale(tx, by, { memberId, code: "66" });
      const sold = (await members.codes.list(tx, by, { status: "sold" })).rows.map((r) => r.code);
      expect(sold.filter((code) => code === "6" || code === "66").sort()).toEqual(["6", "66"]);
    }));

  it("only reverses a posted sale", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const id = await draftSale(tx, by, { memberId, code: "3" });
      await fails(members.sales.requestReversal(tx, by, id, "ลองดู"), "NOT_POSTED");
    }));

  it("lets a finance admin edit a draft but refuses edits once submitted", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const id = await draftSale(tx, by, { memberId, code: "4" });
      await members.sales.saveDraft(tx, FINANCE, id, { amount: "80.00" });
      expect((await members.sales.get(tx, by, id)).amount).toBe("80.00");
      await members.sales.act(tx, by, id, "submit");
      await fails(members.sales.saveDraft(tx, by, id, { amount: "70.00" }), "NOT_DRAFT");
      await fails(members.sales.saveDraft(tx, by, id, { amount: "0" }), "NOT_DRAFT");
    }));

  it("rejects a non-positive amount and an unknown payment method", () =>
    withRollback(async (tx) => {
      const { by } = await ready(tx);
      const { id } = await members.sales.createDraft(tx, by);
      await fails(members.sales.saveDraft(tx, by, id, { amount: "0" }), "AMOUNT_INVALID");
      await fails(members.sales.saveDraft(tx, by, id, { amount: "-5.00" }), "AMOUNT_INVALID");
      await fails(members.sales.saveDraft(tx, by, id, { method: "cheque" as "cash" }), "INVALID");
    }));
});

describe("one form for the member and the code sale", () => {
  it("creates the member with the draft, and edits that same member when the draft is saved again", () =>
    withRollback(async (tx) => {
      await world(tx);
      const by = maker();
      const before = await tx.member.count();
      const { id } = await members.sales.createDraft(tx, by);
      const first = await members.sales.saveDraft(tx, by, id, {
        member: { name: "  คุณสมศรี มีสุข  ", phone: "0811111111", note: "มาจากงานบุญ" },
        code: "0888",
        amount: "9999.00",
        method: "cash",
      });
      expect(first.memberId).toBeTruthy();
      expect(await tx.member.count()).toBe(before + 1);
      expect(await members.get(tx, by, first.memberId as string)).toMatchObject({ name: "คุณสมศรี มีสุข", phone: "0811111111", code: null });

      const again = await members.sales.saveDraft(tx, by, id, { member: { name: "คุณสมศรี ใจดี", phone: "" } });
      expect(again.memberId).toBe(first.memberId);
      expect(await tx.member.count()).toBe(before + 1);
      expect(await members.sales.get(tx, by, id)).toMatchObject({
        memberId: first.memberId,
        memberName: "คุณสมศรี ใจดี",
        memberPhone: null,
        memberNote: "มาจากงานบุญ",
        codeText: "888",
      });

      await members.sales.act(tx, by, id, "submit");
      await members.sales.act(tx, checker(), id, "review");
      expect(await members.get(tx, by, first.memberId as string)).toMatchObject({ name: "คุณสมศรี ใจดี", code: "888" });
    }));

  it("refuses a blank name and leaves no member behind", () =>
    withRollback(async (tx) => {
      const by = maker();
      const before = await tx.member.count();
      const { id } = await members.sales.createDraft(tx, by);
      await fails(members.sales.saveDraft(tx, by, id, { member: { name: "   " }, code: "5", amount: "10.00", method: "cash" }), "INCOMPLETE");
      expect(await tx.member.count()).toBe(before);
      await fails(members.sales.act(tx, by, id, "submit"), "INCOMPLETE");
    }));

  it("only lets a maker change the member details, and keeps personal values out of the audit log", () =>
    withRollback(async (tx) => {
      const by = maker();
      const { id } = await members.sales.createDraft(tx, by);
      const { memberId } = await members.sales.saveDraft(tx, by, id, { member: { name: "ชื่อลับมากที่สุด", phone: "0877777777" } });
      await expect(members.sales.saveDraft(tx, FINANCE, id, { member: { name: "คนอื่น" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
      const rows = await tx.auditLog.findMany({ where: { entityType: "member", entityId: memberId as string } });
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toContain("ชื่อลับมากที่สุด");
      expect(JSON.stringify(rows)).not.toContain("0877777777");
    }));

  it("sells another code to the same member after a reversal, taking the details from the existing member", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      await reverse(tx, by, await postedSale(tx, by, { memberId, code: "11" }));
      const { id } = await members.sales.createDraft(tx, by);
      const saved = await members.sales.saveDraft(tx, by, id, { memberId, member: { name: "คุณสมหญิง รักดี (ใหม่)" }, code: "22", amount: "100.00", method: "cash" });
      expect(saved.memberId).toBe(memberId);
      expect((await members.get(tx, by, memberId)).name).toBe("คุณสมหญิง รักดี (ใหม่)");
    }));

  it("searches the sale list by member name, code or phone, and counts only what matches", () =>
    withRollback(async (tx) => {
      const by = maker();
      const make = async (name: string, phone: string, code: string) => {
        const { id } = await members.sales.createDraft(tx, by);
        await members.sales.saveDraft(tx, by, id, { member: { name, phone }, code, amount: "10.00", method: "cash" });
        return id;
      };
      const a = await make("นายค้นหา หนึ่ง", "0850000001", "70001");
      await make("นายค้นหา สอง", "0850000002", "70002");
      const found = async (q: string) => (await members.sales.list(tx, by, { q })).rows.map((r) => r.id);
      expect(await found("หนึ่ง")).toEqual([a]);
      expect(await found("70001")).toEqual([a]);
      expect(await found("0850000001")).toEqual([a]);
      const both = await members.sales.list(tx, by, { q: "นายค้นหา" });
      expect(both.total).toBe(2);
      expect(both.counts.all).toBe(2);
      expect(await found("ไม่มีใครชื่อนี้")).toEqual([]);
    }));
});

describe("number table", () => {
  const BASE = 5_000_000;
  const pageOf = (n: number) => Math.floor((n - 1) / 100) + 1;

  it("shows every number up to the highest used one, marking sold, pending, locked and free", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      await postedSale(tx, by, { memberId, code: String(BASE + 3) });
      const { id: other } = await members.create(tx, by, { name: "คุณรอตรวจ" });
      await draftSale(tx, by, { memberId: other, code: String(BASE + 5) });
      await members.codes.lockNumbers(tx, FINANCE, { from: BASE + 7, to: BASE + 8, note: "ใช้ในการประมูล" });

      const table = await members.codes.numbers(tx, by, { page: pageOf(BASE + 1) });
      expect(table.max).toBeGreaterThanOrEqual(BASE + 8);
      const at = (n: number) => table.cells.find((c) => c.number === n);
      expect(at(BASE + 1)).toMatchObject({ status: "available", code: String(BASE + 1) });
      expect(at(BASE + 3)).toMatchObject({ status: "sold", memberName: "คุณสมหญิง รักดี" });
      expect(at(BASE + 5)).toMatchObject({ status: "pending", memberName: "คุณรอตรวจ" });
      expect(at(BASE + 7)).toMatchObject({ status: "locked", lockNote: "ใช้ในการประมูล" });
      expect(at(BASE + 8)).toMatchObject({ status: "locked" });
      expect(table.cells.length).toBeGreaterThanOrEqual(8);

      const soldOnly = await members.codes.numbers(tx, by, { status: ["sold"] });
      expect(soldOnly.cells.every((cell) => cell.status === "sold")).toBe(true);
      expect(soldOnly.cells.some((cell) => cell.number === BASE + 3)).toBe(true);
      const soldAndLocked = await members.codes.numbers(tx, by, { status: ["sold", "locked"] });
      expect(soldAndLocked.cells.every((cell) => cell.status === "sold" || cell.status === "locked")).toBe(true);
      expect(soldAndLocked.cells.some((cell) => cell.number === BASE + 7)).toBe(true);
      expect(soldAndLocked.cells.some((cell) => cell.status === "available")).toBe(false);
    }));

  it("counts a sale only until it is reversed, and a reversed number is free again", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const id = await postedSale(tx, by, { memberId, code: String(BASE + 20) });
      const sold = (await members.codes.numbers(tx, by, { page: pageOf(BASE + 20) })).counts.sold;
      await reverse(tx, by, id);
      const after = await members.codes.numbers(tx, by, { page: pageOf(BASE + 20) });
      expect(after.counts.sold).toBe(sold - 1);
      expect(after.cells.find((c) => c.number === BASE + 20)?.status ?? "available").toBe("available");
    }));

  it("stores a code typed with leading zeros as the plain number and shows it in the grid", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      await postedSale(tx, by, { memberId, code: "0099" });
      const table = await members.codes.numbers(tx, by, { page: 1 });
      expect(table.cells.find((c) => c.number === 99)).toMatchObject({ code: "99", status: "sold", memberName: "คุณสมหญิง รักดี" });
      expect(table.specials.some((c) => c.code === "0099")).toBe(false);
    }));

  it("lets only a finance administrator lock numbers, skips sold ones, and refuses a bad or huge range", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      await postedSale(tx, by, { memberId, code: String(BASE + 32) });
      await expect(members.codes.lockNumbers(tx, by, { from: BASE + 30, to: BASE + 31 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await members.codes.lockNumbers(tx, FINANCE, { from: BASE + 30, to: BASE + 33, note: "ประมูล" })).toEqual({ locked: 3, skipped: 1 });
      expect(await members.codes.lockNumbers(tx, FINANCE, { from: BASE + 30, to: BASE + 33 })).toEqual({ locked: 0, skipped: 4 });
      expect(await members.codes.lockNumbers(tx, FINANCE, { from: BASE + 40 })).toEqual({ locked: 1, skipped: 0 });
      await fails(members.codes.lockNumbers(tx, FINANCE, { from: 0 }), "CODE_INVALID");
      await fails(members.codes.lockNumbers(tx, FINANCE, { from: 100_000_000 }), "CODE_INVALID");
      await fails(members.codes.lockNumbers(tx, FINANCE, { from: 10, to: 5 }), "INVALID");
      await fails(members.codes.lockNumbers(tx, FINANCE, { from: 1, to: 501 }), "INVALID");
      const locked = (await members.codes.numbers(tx, by, { page: pageOf(BASE + 30) })).cells.find((c) => c.number === BASE + 30);
      expect(locked).toMatchObject({ status: "locked", lockNote: "ประมูล" });
    }));
});

describe("member tables", () => {
  const fail = (work: (tx: Tx) => Promise<unknown>, pattern: RegExp) => expect(
      withRollback(async (tx) => {
        await work(tx);
      }),
    ).rejects.toThrow(pattern);

  it("rejects a malformed code at the database", () =>
    fail(
      (tx) => tx.$executeRaw`INSERT INTO member_codes (id, code, created_by) VALUES (gen_random_uuid(), '12a', gen_random_uuid())`,
      /member_codes_code_check/,
    ));

  it("cannot change or delete a posted sale", async () => {
    const posted = async (tx: Tx) => {
      const { by, memberId } = await ready(tx);
      return postedSale(tx, by, { memberId, code: "21" });
    };
    await fail(async (tx) => {
      const id = await posted(tx);
      await tx.$executeRaw`UPDATE member_code_sales SET note = 'x' WHERE id = ${id}::uuid`;
    }, /is posted and cannot be changed/);
    await fail(async (tx) => {
      const id = await posted(tx);
      await tx.$executeRaw`DELETE FROM member_code_sales WHERE id = ${id}::uuid`;
    }, /cannot be deleted/);
  });

  it("cannot renumber or delete a sold code", async () => {
    await fail(async (tx) => {
      const { by, memberId } = await ready(tx);
      await postedSale(tx, by, { memberId, code: "31" });
      await tx.$executeRaw`UPDATE member_codes SET code = '32' WHERE code = '31'`;
    }, /cannot be renumbered/);
    await fail(async (tx) => {
      const by = maker();
      await members.codes.create(tx, by, { code: "41" });
      await tx.$executeRaw`DELETE FROM member_codes WHERE code = '41'`;
    }, /cannot be deleted/);
  });
});

describe("number meanings a person writes", () => {
  it("lets a finance administrator replace the generated text for one number and then restore it", () =>
    withRollback(async (tx) => {
      const by = maker();
      await expect(members.codes.saveMeaning(tx, by, { code: "4", shortText: "เลขมงคล", longText: "ใช้ได้" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await members.codes.saveMeaning(tx, FINANCE, { code: "04", shortText: "  เลขที่แก้ได้  ", longText: "คำอธิบายที่เขียนเอง" });
      const of = (rows: { code: string; shortText: string; longText: string }[]) => rows.filter((row) => row.code === "4");
      expect(of(await members.codes.listMeanings(tx, by))).toEqual([{ code: "4", shortText: "เลขที่แก้ได้", longText: "คำอธิบายที่เขียนเอง" }]);
      await members.codes.saveMeaning(tx, FINANCE, { code: "4", shortText: "แก้รอบสอง", longText: "คำยาวรอบสอง" });
      expect(of(await members.codes.listMeanings(tx, FINANCE))).toEqual([{ code: "4", shortText: "แก้รอบสอง", longText: "คำยาวรอบสอง" }]);
      await members.codes.clearMeaning(tx, FINANCE, "4");
      expect(of(await members.codes.listMeanings(tx, FINANCE))).toEqual([]);
      await fails(members.codes.clearMeaning(tx, FINANCE, "4"), "NOT_FOUND");
      await fails(members.codes.saveMeaning(tx, FINANCE, { code: "4", shortText: " ", longText: "มีคำยาว" }), "MEANING_INVALID");
      await fails(members.codes.saveMeaning(tx, FINANCE, { code: "0", shortText: "ก", longText: "ข" }), "CODE_INVALID");
    }));
});

describe("public member numbers", () => {
  const BASE = 6_000_000;
  const pageOf = (n: number) => Math.floor((n - 1) / 100) + 1;

  it("folds pending sales into sold, preserves VIP auction flag on registered auction codes, filters 3 statuses, applies custom meanings, and omits personal data", () =>
    withRollback(async (tx) => {
      const { by, memberId } = await ready(tx);
      const { id: other } = await members.create(tx, by, { name: "คุณรอตรวจลับ" });
      const { id: vipMember } = await members.create(tx, by, { name: "คุณผู้ชนะประมูล" });
      const freeNo = BASE + 50;
      const soldNo = BASE + 51;
      const pendingNo = BASE + 52;
      const vipSoldNo = BASE + 53;
      const lockedNo = BASE + 54;
      await postedSale(tx, by, { memberId, code: String(soldNo) });
      await draftSale(tx, by, { memberId: other, code: String(pendingNo) });
      const { id: vipSaleId } = await members.sales.createDraft(tx, by);
      await members.sales.saveDraft(tx, by, vipSaleId, {
        memberId: vipMember,
        code: String(vipSoldNo),
        amount: "50000.00",
        method: "cash",
        fromAuction: true,
      });
      await members.sales.act(tx, by, vipSaleId, "submit");
      await members.sales.act(tx, checker(), vipSaleId, "review");
      await members.codes.lockNumbers(tx, FINANCE, { from: lockedNo, note: "หมายเหตุลับภายใน" });
      await members.codes.saveMeaning(tx, FINANCE, {
        code: String(soldNo),
        shortText: "เลขมงคลพิเศษ",
        longText: "คำอธิบายสาธารณะที่ผู้ดูแลกำหนด",
      });

      const board = await members.codes.publicNumbers(tx, { page: pageOf(soldNo) });
      const at = (n: number) => board.cells.find((c) => c.number === n);
      expect(at(soldNo)).toEqual({
        number: soldNo,
        code: String(soldNo),
        status: "sold",
        auction: false,
        shortMeaning: "เลขมงคลพิเศษ",
        longMeaning: "คำอธิบายสาธารณะที่ผู้ดูแลกำหนด",
      });
      expect(at(pendingNo)).toMatchObject({ status: "sold", auction: false });
      expect(at(vipSoldNo)).toMatchObject({ status: "sold", auction: true });
      expect(at(lockedNo)).toMatchObject({ status: "locked", auction: true });
      expect(at(freeNo)).toMatchObject({ status: "available", auction: false });
      for (const cell of [at(soldNo), at(pendingNo), at(vipSoldNo), at(lockedNo), at(freeNo)]) {
        expect(Object.keys(cell ?? {}).sort()).toEqual(["auction", "code", "longMeaning", "number", "shortMeaning", "status"]);
        expect(JSON.stringify(cell)).not.toContain("คุณสมหญิง");
        expect(JSON.stringify(cell)).not.toContain("คุณรอตรวจลับ");
        expect(JSON.stringify(cell)).not.toContain("คุณผู้ชนะประมูล");
        expect(JSON.stringify(cell)).not.toContain("หมายเหตุลับภายใน");
      }
      expect(board.counts.sold + board.counts.locked + board.counts.free).toBe(board.max);

      const onlySold = await members.codes.publicNumbers(tx, { status: ["sold"] });
      expect(onlySold.cells.every((c) => c.status === "sold")).toBe(true);
      const soldLast = await members.codes.publicNumbers(tx, { status: ["sold"], page: onlySold.pages });
      expect(soldLast.cells.some((c) => c.number === soldNo && !c.auction)).toBe(true);
      expect(soldLast.cells.some((c) => c.number === pendingNo && !c.auction)).toBe(true);
      expect(soldLast.cells.some((c) => c.number === vipSoldNo && c.auction)).toBe(true);

      const onlyLocked = await members.codes.publicNumbers(tx, { status: ["locked"] });
      expect(onlyLocked.cells.every((c) => c.status === "locked" && c.auction)).toBe(true);
      const lockedLast = await members.codes.publicNumbers(tx, { status: ["locked"], page: onlyLocked.pages });
      expect(lockedLast.cells.some((c) => c.number === lockedNo)).toBe(true);

      const onlyFree = await members.codes.publicNumbers(tx, { status: ["available"] });
      expect(onlyFree.cells.every((c) => c.status === "available" && !c.auction)).toBe(true);
    }));
});
