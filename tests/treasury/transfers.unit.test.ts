import Decimal from "decimal.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  getFinancialAccount: vi.fn(),
  approvalOpen: vi.fn(),
  approvalStatusOfMany: vi.fn(),
  approvalAct: vi.fn(),
  canView: vi.fn(),
  auditRecord: vi.fn(),
  ledgerBalanceOf: vi.fn(),
  ledgerPostEntry: vi.fn(),
  numberingNext: vi.fn(),
  reversalsRequest: vi.fn(),
  docsList: vi.fn(),
  docsAttach: vi.fn(),
  docsRemove: vi.fn(),
  docsOpen: vi.fn(),
}));

vi.mock("@/modules/treasury/internal/accounts", () => ({
  getFinancialAccount: mocks.getFinancialAccount,
}));
vi.mock("@/modules/approval", () => ({
  approval: {
    open: mocks.approvalOpen,
    statusOfMany: mocks.approvalStatusOfMany,
    act: mocks.approvalAct,
  },
  canView: mocks.canView,
}));
vi.mock("@/modules/audit", () => ({
  record: mocks.auditRecord,
}));
vi.mock("@/modules/ledger", () => ({
  ledger: {
    balanceOf: mocks.ledgerBalanceOf,
    postEntry: mocks.ledgerPostEntry,
  },
}));
vi.mock("@/modules/numbering", () => ({
  numbering: { next: mocks.numberingNext },
}));
vi.mock("@/modules/reversals", () => ({
  reversals: { request: mocks.reversalsRequest },
}));
vi.mock("@/modules/documents", () => ({
  documents: {
    list: mocks.docsList,
    attach: mocks.docsAttach,
    remove: mocks.docsRemove,
    open: mocks.docsOpen,
  },
}));

import {
  TRANSFER,
  act,
  attachProof,
  createDraft,
  removeProof,
  requestReversal,
  saveDraft,
} from "@/modules/treasury/internal/transfers";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const CHECKER: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["checker"] };

const ACC_IN = "10000000-0000-4000-8000-000000000001";
const ACC_OUT = "10000000-0000-4000-8000-000000000002";
const TRF_ID = "20000000-0000-4000-8000-000000000001";

function makeTx(row: Record<string, unknown> | null = null) {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    transfer: {
      create: vi.fn().mockResolvedValue({ id: TRF_ID }),
      findUnique: vi.fn().mockResolvedValue(row),
      findMany: vi.fn().mockResolvedValue(row ? [row] : []),
      update: vi.fn().mockResolvedValue(row),
    },
  } as unknown as Tx;
}

const ACCOUNTS = new Map([
  [ACC_IN, { id: ACC_IN, name: "บัญชีรายรับ", type: "bank", active: true, ledgerKey: "BANK", openingAsOf: "2026-01-01" }],
  [ACC_OUT, { id: ACC_OUT, name: "บัญชีซ่อมบำรุง", type: "bank", active: true, ledgerKey: "BANK", openingAsOf: "2026-01-01" }],
]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getFinancialAccount.mockImplementation(async (_tx: Tx, id: string) => ACCOUNTS.get(id) ?? null);
  mocks.approvalOpen.mockResolvedValue({ caseId: "case-1" });
  mocks.canView.mockReturnValue(true);
  mocks.auditRecord.mockResolvedValue(undefined);
  mocks.ledgerBalanceOf.mockResolvedValue(new Decimal("50000.00"));
  mocks.ledgerPostEntry.mockResolvedValue({ entryId: "je-1" });
  mocks.numberingNext.mockResolvedValue({ number: "TRF-2026-0001", year: 2026, seq: 1 });
  mocks.reversalsRequest.mockResolvedValue({ id: "rev-1" });
  mocks.docsList.mockResolvedValue([]);
  mocks.docsAttach.mockResolvedValue({ id: "doc-1" });
  mocks.docsRemove.mockResolvedValue(undefined);
});

describe("treasury.transfers unit rules", () => {
  it("rejects same source and destination account when creating draft", async () => {
    const tx = makeTx();
    await expect(
      createDraft(tx, MAKER, { fromAccountId: ACC_IN, toAccountId: ACC_IN }),
    ).rejects.toMatchObject({ name: "TreasuryError", code: "SAME_ACCOUNT" });
    expect(mocks.approvalOpen).not.toHaveBeenCalled();
  });

  it("opens a Path A approval case on createDraft", async () => {
    const tx = makeTx();
    const created = await createDraft(tx, MAKER, { fromAccountId: ACC_IN, toAccountId: ACC_OUT });
    expect(created.id).toBe(TRF_ID);
    expect(mocks.approvalOpen).toHaveBeenCalledWith(tx, {
      recordType: TRANSFER,
      recordId: TRF_ID,
      path: "A",
      amount: "0.00",
      makerId: MAKER.id,
    });
  });

  it("blocks submit when source account balance is lower than transfer amount", async () => {
    mocks.ledgerBalanceOf.mockResolvedValue(new Decimal("4999.99"));
    mocks.approvalStatusOfMany.mockResolvedValue(new Map([[TRF_ID, { caseId: "case-1", status: "draft", round: 1 }]]));
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: new Decimal("5000.00"),
      transferredOn: new Date("2026-06-01T00:00:00.000Z"),
      note: "โอนงบซ่อมบำรุง",
      makerId: MAKER.id,
      docNumber: null,
      journalEntryId: null,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: null,
    });

    await expect(act(tx, MAKER, TRF_ID, "submit")).rejects.toMatchObject({
      name: "TreasuryError",
      code: "INSUFFICIENT_BALANCE",
    });
    expect(mocks.approvalAct).not.toHaveBeenCalled();
  });

  it("blocks submit when transfer date is before either account opening balance", async () => {
    mocks.approvalStatusOfMany.mockResolvedValue(new Map([[TRF_ID, { caseId: "case-1", status: "draft", round: 1 }]]));
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: new Decimal("1000.00"),
      transferredOn: new Date("2025-12-31T00:00:00.000Z"),
      note: null,
      makerId: MAKER.id,
      docNumber: null,
      journalEntryId: null,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: null,
    });

    await expect(act(tx, MAKER, TRF_ID, "submit")).rejects.toMatchObject({
      name: "TreasuryError",
      code: "BEFORE_OPENING",
    });
  });

  it("acquires advisory lock and blocks review->post if source balance became insufficient", async () => {
    mocks.ledgerBalanceOf.mockResolvedValue(new Decimal("999.99"));
    mocks.approvalStatusOfMany.mockResolvedValue(
      new Map([[TRF_ID, { caseId: "case-1", status: "pending_review", round: 1 }]]),
    );
    mocks.approvalAct.mockResolvedValue({ status: "posted" });
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: new Decimal("1000.00"),
      transferredOn: new Date("2026-06-01T00:00:00.000Z"),
      note: null,
      makerId: MAKER.id,
      docNumber: null,
      journalEntryId: null,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: null,
    });

    await expect(act(tx, CHECKER, TRF_ID, "review")).rejects.toMatchObject({
      name: "TreasuryError",
      code: "INSUFFICIENT_BALANCE",
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mocks.ledgerPostEntry).not.toHaveBeenCalled();
  });

  it("posts balanced Dr destination / Cr source entry without requiring a slip", async () => {
    mocks.ledgerBalanceOf.mockResolvedValue(new Decimal("10000.00"));
    mocks.approvalStatusOfMany.mockResolvedValue(
      new Map([[TRF_ID, { caseId: "case-1", status: "pending_review", round: 1 }]]),
    );
    mocks.approvalAct.mockResolvedValue({ status: "posted" });
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: new Decimal("10000.00"),
      transferredOn: new Date("2026-06-01T00:00:00.000Z"),
      note: "งบซ่อมบำรุง",
      makerId: MAKER.id,
      docNumber: null,
      journalEntryId: null,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: null,
    });

    const res = await act(tx, CHECKER, TRF_ID, "review");
    expect(res).toEqual({ status: "posted", docNumber: "TRF-2026-0001" });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mocks.numberingNext).toHaveBeenCalledWith(tx, "TRF", expect.any(Date));
    expect(mocks.ledgerPostEntry).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        sourceType: TRANSFER,
        sourceId: TRF_ID,
        occurredOn: "2026-06-01",
        lines: [
          { accountKey: "BANK", debit: "10000.00", financialAccountId: ACC_OUT },
          { accountKey: "BANK", credit: "10000.00", financialAccountId: ACC_IN },
        ],
      }),
      CHECKER.id,
    );
  });

  it("validates amount and supports optional proof attach/remove on draft", async () => {
    mocks.approvalStatusOfMany.mockResolvedValue(new Map([[TRF_ID, { caseId: "case-1", status: "draft", round: 1 }]]));
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: null,
      transferredOn: null,
      note: null,
      makerId: MAKER.id,
      docNumber: null,
      journalEntryId: null,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: null,
    });

    await expect(saveDraft(tx, MAKER, TRF_ID, { amount: "0" })).rejects.toMatchObject({ code: "INVALID" });
    await saveDraft(tx, MAKER, TRF_ID, { amount: "2500.50", transferredOn: "2026-06-01", note: "  ซ่อมหลังคา  " });
    expect(tx.transfer.update).toHaveBeenCalledWith({
      where: { id: TRF_ID },
      data: {
        amount: "2500.50",
        transferredOn: new Date("2026-06-01T00:00:00.000Z"),
        note: "ซ่อมหลังคา",
      },
    });

    const attached = await attachProof(tx, MAKER, TRF_ID, { name: "slip.jpg", bytes: new Uint8Array([1, 2, 3]) });
    expect(attached.documentId).toBe("doc-1");

    mocks.docsList.mockResolvedValue([{ id: "doc-1" }]);
    await removeProof(tx, MAKER, TRF_ID, "doc-1", "อัปโหลดผิดรูป");
    expect(mocks.docsRemove).toHaveBeenCalledWith(tx, MAKER, "doc-1", "อัปโหลดผิดรูป");
  });

  it("allows requesting reversal only for posted transfers", async () => {
    mocks.approvalStatusOfMany.mockResolvedValue(new Map([[TRF_ID, { caseId: "case-1", status: "posted", round: 1 }]]));
    const tx = makeTx({
      id: TRF_ID,
      fromAccountId: ACC_IN,
      toAccountId: ACC_OUT,
      amount: new Decimal("3000.00"),
      transferredOn: new Date("2026-06-01T00:00:00.000Z"),
      note: null,
      makerId: MAKER.id,
      docNumber: "TRF-2026-0001",
      journalEntryId: "je-1",
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      postedAt: new Date("2026-06-01T01:00:00.000Z"),
    });

    const res = await requestReversal(tx, MAKER, TRF_ID, "โอนผิดบัญชี");
    expect(res).toEqual({ reversalId: "rev-1" });
    expect(mocks.reversalsRequest).toHaveBeenCalledWith(tx, MAKER, {
      sourceType: TRANSFER,
      sourceId: TRF_ID,
      entryId: "je-1",
      amount: "3000.00",
      reason: "โอนผิดบัญชี",
    });
  });
});
