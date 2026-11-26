import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { expenses } from "@/modules/expenses";
import { settings } from "@/modules/settings";
import { disconnect, withRollback } from "../helpers/db";
import {
  approver,
  checker,
  daysAgo,
  draftExpense,
  maker,
  pdf,
  today,
  tempDocumentStorage,
  world,
} from "../helpers/expenses";
import { setTestLimits } from "../helpers/limits";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

async function expectCode(promise: Promise<unknown>, code: string, name = "ExpenseError") {
  await expect(promise).rejects.toMatchObject({ name, code });
}

const caseOf = (tx: Tx, id: string) =>
  tx.approvalCase.findUniqueOrThrow({ where: { recordType_recordId: { recordType: "expense", recordId: id } } });

describe("expense submit", () => {
  it("submit lists missing fields in INCOMPLETE.fields", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      const error = await expenses.act(tx, owner, id, "submit").catch((e: unknown) => e);
      expect(error).toMatchObject({ name: "ExpenseError", code: "INCOMPLETE" });
      expect((error as { fields: string[] }).fields.sort()).toEqual(["expenseDate", "lines", "payee"]);
      expect((await expenses.preview(tx, owner, id)).missing).toEqual(expect.arrayContaining(["payee", "expenseDate", "lines"]));
    });
  });

  it("submit moves to pending_review, locks the requirement and audits", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { amount: "4000.00" });
      expect(await expenses.act(tx, owner, id, "submit")).toEqual({ status: "pending_review", warnings: [] });
      expect((await caseOf(tx, id)).requirement).toMatchObject({ minTier: 0, requiredApprovals: 1 });
      const audit = await listAudit(tx, { entityType: "expense", entityId: id });
      expect(audit.map((a) => a.action)).toContain("submit");
    });
  });

  it("only the owner can submit", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      await expectCode(expenses.act(tx, maker(), id, "submit"), "NOT_FOUND");
    });
  });

  it("submit without files and without noEvidenceReason is EVIDENCE_REQUIRED; with a reason it passes and flags no_evidence", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { withFile: false });
      await expectCode(expenses.act(tx, owner, id, "submit"), "EVIDENCE_REQUIRED");
      await expenses.saveDraft(tx, owner, id, { noEvidenceReason: "ร้านค้าไม่มีใบเสร็จ" });
      await expenses.act(tx, owner, id, "submit");
      expect((await expenses.get(tx, owner, id)).flags).toEqual(["no_evidence"]);
    });
  });

  it("a stale noEvidenceReason is dropped when a file exists", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { noEvidenceReason: "เผื่อไว้" });
      await expenses.act(tx, owner, id, "submit");
      const detail = await expenses.get(tx, owner, id);
      expect(detail.flags).toEqual([]);
      expect(detail.noEvidenceReason).toBeNull();
    });
  });

  it("expense dated exactly 7 days before the draft is not backdated, 8 days is and needs backdatedReason", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      // เวลาไทยข้ามเที่ยงคืนที่ 17:00 UTC: 16:59Z ยังเป็นวันที่ 10, 17:00Z เป็นวันที่ 11
      const cases: { createdAt: string; thaiDay: string }[] = [
        { createdAt: "2026-11-10T16:59:00.000Z", thaiDay: "2026-11-10" },
        { createdAt: "2026-11-10T17:00:00.000Z", thaiDay: "2026-11-11" },
      ];
      for (const c of cases) {
        const exactSeven = await draftExpense(tx, owner, w, { expenseDate: daysAgo(7, c.thaiDay) });
        await tx.expense.update({ where: { id: exactSeven }, data: { createdAt: new Date(c.createdAt) } });
        await expenses.act(tx, owner, exactSeven, "submit");
        expect((await expenses.get(tx, owner, exactSeven)).flags).not.toContain("backdated");

        const eight = await draftExpense(tx, owner, w, { expenseDate: daysAgo(8, c.thaiDay) });
        await tx.expense.update({ where: { id: eight }, data: { createdAt: new Date(c.createdAt) } });
        await expectCode(expenses.act(tx, owner, eight, "submit"), "REASON_REQUIRED");
        expect((await expenses.preview(tx, owner, eight)).flags).toContain("backdated");
        await expenses.saveDraft(tx, owner, eight, { backdatedReason: "ใบเสร็จมาช้า" });
        await expenses.act(tx, owner, eight, "submit");
        expect((await expenses.get(tx, owner, eight)).flags).toContain("backdated");
      }
    });
  });

  it("a stale backdatedReason is dropped when the date is recent", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { backdatedReason: "เผื่อไว้" });
      await expenses.act(tx, owner, id, "submit");
      expect((await expenses.get(tx, owner, id)).flags).toEqual([]);
    });
  });

  it("after sendBack, raising the total moves the case to the higher approval range on resubmit", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { amount: "4000.00" });
      await expenses.act(tx, owner, id, "submit");
      expect((await caseOf(tx, id)).requirement).toMatchObject({ minTier: 0, requiredApprovals: 1 });

      await expenses.act(tx, checker(), id, "sendBack", { reason: "ยอดไม่ครบ" });
      await expenses.saveDraft(tx, owner, id, { lines: [{ categoryId: w.categoryId, description: "ค่าของ", amount: "90000.00" }] });
      await expenses.act(tx, owner, id, "submit");
      const row = await caseOf(tx, id);
      expect(row.amount.toFixed(2)).toBe("90000.00");
      expect(row.requirement).toMatchObject({ minTier: 2, requiredApprovals: 2 });
    });
  });

  it("changing limits after submit does not change the case", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { amount: "4000.00" });
      await expenses.act(tx, owner, id, "submit");
      await setTestLimits(tx, [{ minAmount: "0.00", maxAmount: null, minTier: 3, requiredApprovals: 3 }]);
      expect((await caseOf(tx, id)).requirement).toMatchObject({ minTier: 0, requiredApprovals: 1 });
      await expenses.act(tx, checker(), id, "review");
      expect((await expenses.act(tx, approver(1), id, "approve")).status).toBe("approved");
    });
  });

});

describe("expense duplicates", () => {
  const base = { vendorRef: "INV-1001", payee: "ร้านก", amount: "1500.00" };

  async function submitted(tx: Tx, w: Awaited<ReturnType<typeof world>>, o: Parameters<typeof draftExpense>[3] = {}) {
    const owner = maker();
    const id = await draftExpense(tx, owner, w, { ...base, expenseDate: today(), ...o });
    await expenses.act(tx, owner, id, "submit");
    return { owner, id };
  }

  it("duplicate by vendorRef+payee+date+total warns and submit without duplicateAckReason is DUPLICATE_UNACKNOWLEDGED", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const first = await submitted(tx, w);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, base);
      const preview = await expenses.preview(tx, owner, id);
      expect(preview.duplicates).toEqual([
        expect.objectContaining({ id: first.id, payee: "ร้านก", expenseDate: today(), total: "1500.00" }),
      ]);
      await expectCode(expenses.act(tx, owner, id, "submit"), "DUPLICATE_UNACKNOWLEDGED");
    });
  });

  it("matching ignores case and surrounding spaces", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      await submitted(tx, w, { vendorRef: "Inv-A1", payee: "Shop A" });
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { ...base, vendorRef: "  inv-a1 ", payee: " SHOP a  " });
      expect((await expenses.preview(tx, owner, id)).duplicates).toHaveLength(1);
    });
  });

  it("different date, total, payee or vendorRef is not a duplicate", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      await submitted(tx, w);
      const owner = maker();
      for (const patch of [
        { expenseDate: daysAgo(1) },
        { amount: "1500.01" },
        { payee: "ร้านข" },
        { vendorRef: "INV-1002" },
      ]) {
        const id = await draftExpense(tx, owner, w, { ...base, ...patch });
        expect((await expenses.preview(tx, owner, id)).duplicates).toHaveLength(0);
      }
    });
  });

  it("rejected and cancelled expenses still count; a draft that was never submitted does not", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const rejected = await submitted(tx, w, { vendorRef: "R-1" });
      await expenses.act(tx, checker(), rejected.id, "reject", { reason: "ไม่ถูกต้อง" });

      const cancelled = await submitted(tx, w, { vendorRef: "C-1" });
      await expenses.act(tx, checker(), cancelled.id, "sendBack", { reason: "แก้ไข" });
      await expenses.act(tx, cancelled.owner, cancelled.id, "cancel", { reason: "ไม่ทำแล้ว" });

      await draftExpense(tx, maker(), w, { ...base, vendorRef: "D-1" });

      const owner = maker();
      for (const [ref, expected] of [["R-1", 1], ["C-1", 1], ["D-1", 0]] as const) {
        const id = await draftExpense(tx, owner, w, { ...base, vendorRef: ref });
        expect((await expenses.preview(tx, owner, id)).duplicates).toHaveLength(expected);
      }
    });
  });

  it("an empty vendorRef is never a duplicate", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      await submitted(tx, w, { vendorRef: "" });
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { vendorRef: "   " });
      expect((await expenses.preview(tx, owner, id)).duplicates).toHaveLength(0);
      await expenses.act(tx, owner, id, "submit");
    });
  });

  it("duplicate with an acknowledgement reason passes and flags duplicate", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      await submitted(tx, w);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { ...base, duplicateAckReason: "ซื้อของสองครั้งจริง" });
      await expenses.act(tx, owner, id, "submit");
      expect((await expenses.get(tx, owner, id)).flags).toEqual(["duplicate"]);
    });
  });
});

describe("expense files", () => {
  it("the 11th file gets FILE_LIMIT and removed files do not count", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { withFile: false });
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        ids.push((await expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: `a${i}.pdf`, bytes: pdf() } })).documentId);
      }
      await expectCode(expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "x.pdf", bytes: pdf() } }), "FILE_LIMIT");
      await expenses.removeFile(tx, owner, id, ids[0] as string, "ซ้ำ");
      await expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "x.pdf", bytes: pdf() } });
    });
  });

  it("an invalid file surfaces the document error and removeFile is owner-only", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w, { withFile: false });
      await expect(
        expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "a.pdf", bytes: new TextEncoder().encode("text") } }),
      ).rejects.toMatchObject({ name: "DocumentError", code: "INVALID_TYPE" });
      const { documentId } = await expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "a.pdf", bytes: pdf() } });
      await expectCode(expenses.removeFile(tx, maker(), id, documentId, "x"), "NOT_FOUND");
    });
  });

  it("removeFile after submit gets NOT_DRAFT, and attaching a receipt after submit is refused", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      const file = (await expenses.get(tx, owner, id)).files[0];
      await expenses.act(tx, owner, id, "submit");
      await expectCode(expenses.removeFile(tx, owner, id, file?.id as string, "ผิดไฟล์"), "NOT_DRAFT");
      await expectCode(
        expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "b.pdf", bytes: pdf() } }),
        "NOT_DRAFT",
      );
    });
  });

  it("openFile writes a view audit row, is NOT_FOUND for system_admin and for a document of another expense", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      const other = await draftExpense(tx, owner, w);
      const file = (await expenses.get(tx, owner, id)).files[0];
      const otherFile = (await expenses.get(tx, owner, other)).files[0];

      const opened = await expenses.openFile(tx, owner, id, file?.id as string);
      expect(opened).toMatchObject({ fileName: "ใบเสร็จ.pdf", mime: "application/pdf" });
      const audit = await listAudit(tx, { entityType: "document", entityId: file?.id as string });
      expect(audit.map((a) => a.action)).toEqual(["attach", "view"]);

      await expectCode(expenses.openFile(tx, { id: randomUUID(), roles: ["system_admin"] }, id, file?.id as string), "NOT_FOUND");
      await expectCode(expenses.openFile(tx, owner, id, otherFile?.id as string), "NOT_FOUND");
      await expectCode(expenses.openFile(tx, owner, id, randomUUID()), "NOT_FOUND");
    });
  });
});

describe("categories used by expenses stay deactivatable", () => {
  it("a category with posted expenses can still be deactivated (history keeps its name)", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      await settings.deactivateCategory(tx, { id: randomUUID(), roles: ["system_admin"] }, w.categoryId, "เลิกใช้");
      expect((await expenses.get(tx, owner, id)).lines[0]?.categoryName).toMatch(/^หมวด ก/);
    });
  });
});
