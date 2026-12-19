// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import type { FinancialAccountRow, TransferDetail } from "@/modules/treasury";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  listFinancialAccounts: vi.fn(),
  getTransfer: vi.fn(),
  listProofs: vi.fn(),
  historyOf: vi.fn(),
  listByStatus: vi.fn(),
  listReversals: vi.fn(),
  displayNames: vi.fn(),
  createTransferDraftAction: vi.fn(),
  saveTransferDraftAction: vi.fn(),
  actOnTransferAction: vi.fn(),
  requestTransferReversalAction: vi.fn(),
  removeTransferProofAction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/db", () => ({
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({
  requireActor: mocks.requireActor,
}));
vi.mock("@/modules/identity", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/identity")>();
  return {
    ...actual,
    displayNames: mocks.displayNames,
  };
});
vi.mock("@/modules/approval", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/approval")>();
  return {
    ...actual,
    approval: {
      historyOf: mocks.historyOf,
      listByStatus: mocks.listByStatus,
    },
  };
});
vi.mock("@/modules/reversals", () => ({
  reversals: {
    list: mocks.listReversals,
    get: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock("@/modules/treasury", () => ({
  TRANSFER: "transfer",
  treasury: {
    listFinancialAccounts: mocks.listFinancialAccounts,
    openingBalances: { get: vi.fn() },
    transfers: {
      get: mocks.getTransfer,
      listProofs: mocks.listProofs,
    },
  },
}));
vi.mock("@/app/(app)/app/(guarded)/treasury/transfers/actions", () => ({
  createTransferDraftAction: mocks.createTransferDraftAction,
  saveTransferDraftAction: mocks.saveTransferDraftAction,
  actOnTransferAction: mocks.actOnTransferAction,
  requestTransferReversalAction: mocks.requestTransferReversalAction,
  removeTransferProofAction: mocks.removeTransferProofAction,
}));

import { TransferForm } from "@/app/(app)/app/(guarded)/treasury/transfers/TransferForm";
import TransferDetailPage from "@/app/(app)/app/(guarded)/treasury/transfers/[id]/page";
import QueuePage from "@/app/(app)/app/(guarded)/queue/page";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const CHECKER: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["checker"] };

const ACC_1 = "10000000-0000-4000-8000-000000000001";
const ACC_2 = "10000000-0000-4000-8000-000000000002";
const TRF_ID = "20000000-0000-4000-8000-000000000001";

const SAMPLE_ACCOUNTS: FinancialAccountRow[] = [
  { id: ACC_1, name: "บัญชีรายรับ", type: "bank", bankName: "ธนาคาร ก", accountNumber: "••••1111", active: true, balance: "50000.00" },
  { id: ACC_2, name: "บัญชีซ่อมบำรุง", type: "bank", bankName: "ธนาคาร ข", accountNumber: "••••2222", active: true, balance: "1000.00" },
];

const PENDING_TRANSFER: TransferDetail = {
  id: TRF_ID,
  fromAccountId: ACC_1,
  toAccountId: ACC_2,
  amount: "15000.00",
  transferredOn: "2026-06-01",
  note: "โอนงบซ่อมบำรุงประจำเดือน",
  makerId: MAKER.id,
  docNumber: null,
  status: "pending_review",
  round: 1,
  createdAt: new Date("2026-06-01T00:00:00Z"),
  postedAt: null,
  journalEntryId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.listFinancialAccounts.mockResolvedValue(SAMPLE_ACCOUNTS);
  mocks.getTransfer.mockResolvedValue(PENDING_TRANSFER);
  mocks.listProofs.mockResolvedValue([]);
  mocks.historyOf.mockResolvedValue([]);
  mocks.listByStatus.mockResolvedValue([]);
  mocks.listReversals.mockResolvedValue([]);
  mocks.displayNames.mockResolvedValue(new Map([[MAKER.id, "สมชาย"]]));
  mocks.createTransferDraftAction.mockResolvedValue({ ok: true, id: TRF_ID });
  mocks.saveTransferDraftAction.mockResolvedValue({ ok: true });
  mocks.actOnTransferAction.mockResolvedValue({ ok: true, status: "pending_review" });
  mocks.requestTransferReversalAction.mockResolvedValue({ ok: true });
  mocks.removeTransferProofAction.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("TransferForm", () => {
  it("validates same account and insufficient balance, then submits without slip", async () => {
    const user = userEvent.setup();
    render(
      <TransferForm
        accounts={SAMPLE_ACCOUNTS.map(({ id, name, balance }) => ({ id, name, balance }))}
      />,
    );

    // เลือกบัญชีเดียวกัน -> ต้องขึ้น error
    await user.selectOptions(screen.getByLabelText(/บัญชีต้นทาง/), ACC_1);
    await user.selectOptions(screen.getByLabelText(/บัญชีปลายทาง/), ACC_1);
    await user.type(screen.getByLabelText(/จำนวนเงินที่โอน/), "1000");
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getByText(/บัญชีปลายทางต้องไม่ใช่บัญชีเดียวกับบัญชีต้นทาง/)).toBeTruthy();
    expect(mocks.createTransferDraftAction).not.toHaveBeenCalled();

    // เลือกบัญชีปลายทางถูกต้อง แต่กรอกเกินยอดคงเหลือ 50,000 -> ต้องขึ้น error
    await user.selectOptions(screen.getByLabelText(/บัญชีปลายทาง/), ACC_2);
    await user.clear(screen.getByLabelText(/จำนวนเงินที่โอน/));
    await user.type(screen.getByLabelText(/จำนวนเงินที่โอน/), "60000");
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getByText(/ยอดคงเหลือของบัญชีต้นทางไม่พอ/)).toBeTruthy();
    expect(mocks.createTransferDraftAction).not.toHaveBeenCalled();

    // กรอกยอดไม่เกินคงเหลือและไม่แนบสลิป -> ส่งตรวจได้
    await user.clear(screen.getByLabelText(/จำนวนเงินที่โอน/));
    await user.type(screen.getByLabelText(/จำนวนเงินที่โอน/), "15000");
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));

    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));

    await waitFor(() =>
      expect(mocks.createTransferDraftAction).toHaveBeenCalledWith({
        fromAccountId: ACC_1,
        toAccountId: ACC_2,
      }),
    );
    await waitFor(() =>
      expect(mocks.saveTransferDraftAction).toHaveBeenCalledWith(
        expect.objectContaining({
          id: TRF_ID,
          amount: "15000.00",
        }),
      ),
    );
    await waitFor(() =>
      expect(mocks.actOnTransferAction).toHaveBeenCalledWith({ id: TRF_ID, action: "submit" }),
    );
    expect(mocks.push).toHaveBeenCalledWith(`/app/treasury/transfers/${TRF_ID}`);
  });

  it("supports swapping accounts, quick percentage chips via Decimal, and hides balances when null", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <TransferForm
        accounts={SAMPLE_ACCOUNTS.map(({ id, name, type, bankName, accountNumber, balance }) => ({
          id,
          name,
          type,
          bankName,
          accountNumber,
          balance,
        }))}
      />,
    );

    const fromSelect = screen.getByLabelText(/บัญชีต้นทาง/) as HTMLSelectElement;
    const toSelect = screen.getByLabelText(/บัญชีปลายทาง/) as HTMLSelectElement;
    await user.selectOptions(fromSelect, ACC_1);
    await user.selectOptions(toSelect, ACC_2);

    // กด 50% ของ 50,000 -> 25,000.00
    await user.click(screen.getByRole("button", { name: "50%" }));
    expect((screen.getByLabelText(/จำนวนเงินที่โอน/) as HTMLInputElement).value).toBe("25,000.00");

    // กดสลับบัญชี
    await user.click(screen.getByRole("button", { name: "สลับบัญชี" }));
    expect(fromSelect.value).toBe(ACC_2);
    expect(toSelect.value).toBe(ACC_1);

    // เมื่อผู้ใช้ไม่มี report.view (balance: null) ต้องไม่แสดงปุ่มสัดส่วนหรือยอดคงเหลือ
    rerender(
      <TransferForm
        accounts={SAMPLE_ACCOUNTS.map(({ id, name, type, bankName, accountNumber }) => ({
          id,
          name,
          type,
          bankName,
          accountNumber,
          balance: null,
        }))}
      />,
    );
    expect(screen.queryByRole("button", { name: "50%" })).toBeNull();
    expect(screen.queryByText(/ประมาณการยอดคงเหลือหลังโอน/)).toBeNull();
  });
});

describe("TransferDetailPage & Queue integration", () => {
  it("shows review controls for checker on a pending transfer", async () => {
    mocks.requireActor.mockResolvedValue(CHECKER);
    render(await TransferDetailPage({ params: Promise.resolve({ id: TRF_ID }) }));

    expect(screen.getByText("15,000.00 บาท")).toBeTruthy();
    expect(screen.getByText("บัญชีรายรับ")).toBeTruthy();
    expect(screen.getByText("บัญชีซ่อมบำรุง")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ตรวจสอบและบันทึกโอนเงิน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งกลับแก้ไข" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ไม่อนุมัติ" })).toBeTruthy();
  });

  it("shows reversal button for maker on a posted transfer", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.getTransfer.mockResolvedValue({
      ...PENDING_TRANSFER,
      status: "posted",
      docNumber: "TRF-2026-0001",
      postedAt: new Date("2026-06-01T02:00:00Z"),
      journalEntryId: "je-1",
    });
    render(await TransferDetailPage({ params: Promise.resolve({ id: TRF_ID }) }));

    expect(screen.getByText(/TRF-2026-0001/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "ขอกลับรายการ" })).toBeTruthy();
  });

  it("lists pending transfers inside /app/queue for checker", async () => {
    mocks.requireActor.mockResolvedValue(CHECKER);
    mocks.listByStatus.mockImplementation(async (_tx: unknown, status: string) =>
      status === "pending_review"
        ? [
            {
              id: "case-1",
              recordType: "transfer",
              recordId: TRF_ID,
              path: "A",
              amount: "15000.00",
              makerId: MAKER.id,
              status: "pending_review",
              round: 1,
              createdAt: new Date("2026-06-01T00:00:00Z"),
            },
          ]
        : [],
    );

    render(await QueuePage());

    expect(screen.getByText(/โอนเงินระหว่างบัญชี/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /โอนเงิน บัญชีรายรับ → บัญชีซ่อมบำรุง/ });
    expect(link.getAttribute("href")).toBe(`/app/treasury/transfers/${TRF_ID}`);
  });
});
