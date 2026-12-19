// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import type { FinancialAccountRow, OpeningBalanceDetail } from "@/modules/treasury";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  listFinancialAccounts: vi.fn(),
  listOpenings: vi.fn(),
  listTransfers: vi.fn(),
  createFinancialAccountAction: vi.fn(),
  deactivateFinancialAccountAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn(), replace: vi.fn() }),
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
vi.mock("@/modules/treasury", () => ({
  treasury: {
    listFinancialAccounts: mocks.listFinancialAccounts,
    openingBalances: {
      list: mocks.listOpenings,
    },
    transfers: {
      list: mocks.listTransfers,
    },
  },
}));
vi.mock("@/app/(app)/app/(guarded)/treasury/actions", () => ({
  createFinancialAccountAction: mocks.createFinancialAccountAction,
  deactivateFinancialAccountAction: mocks.deactivateFinancialAccountAction,
}));

import TreasuryPage from "@/app/(app)/app/(guarded)/treasury/page";
import { AccountForm } from "@/app/(app)/app/(guarded)/treasury/AccountForm";
import { DeactivateButton } from "@/app/(app)/app/(guarded)/treasury/DeactivateButton";

const MAKER: Actor = { id: "00000000-0000-4000-8000-000000000001", roles: ["maker"] };
const CHECKER: Actor = { id: "00000000-0000-4000-8000-000000000002", roles: ["checker"] };
const FINANCE: Actor = { id: "00000000-0000-4000-8000-000000000003", roles: ["finance_admin"] };
const ADMIN: Actor = { id: "00000000-0000-4000-8000-000000000004", roles: ["system_admin"] };

const SAMPLE_ACCOUNTS: FinancialAccountRow[] = [
  { id: "a1", name: "เงินสดย่อย", type: "cash", bankName: null, accountNumber: null, active: true, balance: "1234.50" },
  {
    id: "a2",
    name: "ออมทรัพย์หลัก",
    type: "bank",
    bankName: "ธนาคารทดสอบ",
    accountNumber: "123-4-56789-0",
    active: true,
    balance: "10000.25",
  },
  { id: "a3", name: "บัญชีเก่า", type: "cash", bankName: null, accountNumber: null, active: false, balance: "0.00" },
];

const SAMPLE_OPENINGS: OpeningBalanceDetail[] = [
  {
    id: "o1",
    financialAccountId: "a1",
    asOf: "2026-01-01",
    makerId: MAKER.id,
    docNumber: "OB-2026-0001",
    postedAt: new Date("2026-01-01T00:00:00Z"),
    status: "posted",
    round: 1,
    journalEntryId: "je-1",
    lines: [{ amount: "1234.50" }],
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
  mocks.listFinancialAccounts.mockResolvedValue(SAMPLE_ACCOUNTS);
  mocks.listOpenings.mockResolvedValue(SAMPLE_OPENINGS);
  mocks.listTransfers.mockResolvedValue([]);
  mocks.createFinancialAccountAction.mockResolvedValue({ ok: true });
  mocks.deactivateFinancialAccountAction.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("TreasuryPage redesign", () => {
  it("blocks system_admin alone without hitting the database", async () => {
    mocks.requireActor.mockResolvedValue(ADMIN);
    render(await TreasuryPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("shows combined, cash, and bank totals accurately via Decimal and renders finance_admin controls", async () => {
    mocks.requireActor.mockResolvedValue(FINANCE);
    render(await TreasuryPage());

    expect(screen.getByText("11,234.75")).toBeTruthy();
    expect(screen.getAllByText(/1,234\.50/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/10,000\.25/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("123-4-56789-0")).toBeTruthy();

    expect(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" })).toBeTruthy();
    const liveRow = screen.getByText("เงินสดย่อย").closest("li") as HTMLElement;
    expect(within(liveRow).getByRole("button", { name: "ปิดใช้งานบัญชี เงินสดย่อย" })).toBeTruthy();
    const closedRow = screen.getByText("บัญชีเก่า").closest("li") as HTMLElement;
    expect(within(closedRow).getByText("ปิดใช้งาน")).toBeTruthy();
    expect(within(closedRow).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /ลบ/ })).toBeNull();
  });

  it("hides balances and management forms for maker and portals the ยอดยกมา popup to document.body", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    mocks.listFinancialAccounts.mockResolvedValue(SAMPLE_ACCOUNTS.map((a) => ({ ...a, balance: null })));
    render(await TreasuryPage());

    const row = screen.getByText("เงินสดย่อย").closest("li") as HTMLElement;
    expect(row.textContent).not.toContain("บาท");
    expect(screen.queryByRole("button", { name: "เพิ่มบัญชีเงิน" })).toBeNull();
    expect(screen.getByRole("link", { name: "โอนเงินระหว่างบัญชี" }).getAttribute("href")).toBe("/app/treasury/transfers/new");
    expect(screen.queryByRole("heading", { name: "ยอดยกมา" })).toBeNull();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ยอดยกมา" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(within(dialog).getByRole("heading", { name: "ยอดยกมา" })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "บันทึกยอดยกมา" }).getAttribute("href")).toBe("/app/treasury/opening/new");
  });

  it("shows balances for checker without record.create link in ยอดยกมา", async () => {
    mocks.requireActor.mockResolvedValue(CHECKER);
    mocks.listFinancialAccounts.mockResolvedValue(
      SAMPLE_ACCOUNTS.map((a) => (a.accountNumber ? { ...a, accountNumber: "••••7890" } : a)),
    );
    render(await TreasuryPage());

    const bankRow = screen.getByText("ออมทรัพย์หลัก").closest("li") as HTMLElement;
    expect(bankRow.textContent).toContain("••••7890");
    expect(bankRow.textContent).toContain("10,000.25");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ยอดยกมา" }));
    expect(screen.queryByRole("link", { name: "บันทึกยอดยกมา" })).toBeNull();
  });
});

describe("AccountForm popup", () => {
  it("portals to document.body, validates bank fields, submits and refreshes", async () => {
    const user = userEvent.setup();
    render(<AccountForm />);

    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement?.parentElement).toBe(document.body);

    await user.click(within(dialog).getByRole("radio", { name: /ธนาคาร/ }));
    await user.click(within(dialog).getByRole("button", { name: "บันทึกบัญชีเงิน" }));
    expect(mocks.createFinancialAccountAction).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText(/ชื่อบัญชี/).getAttribute("aria-invalid")).toBe("true");
    expect(within(dialog).getByLabelText(/ชื่อธนาคาร/).getAttribute("aria-invalid")).toBe("true");

    await user.type(within(dialog).getByLabelText(/ชื่อบัญชี/), "ออมทรัพย์ใหม่");
    await user.type(within(dialog).getByLabelText(/ชื่อธนาคาร/), "ธนาคารทดสอบ");
    await user.type(within(dialog).getByLabelText("เลขที่บัญชี"), "123-4-56789-0");
    await user.click(within(dialog).getByRole("button", { name: "บันทึกบัญชีเงิน" }));

    await waitFor(() =>
      expect(mocks.createFinancialAccountAction).toHaveBeenCalledWith({
        name: "ออมทรัพย์ใหม่",
        type: "bank",
        bankName: "ธนาคารทดสอบ",
        accountNumber: "123-4-56789-0",
      }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("ออมทรัพย์ใหม่");
    expect(mocks.refresh).toHaveBeenCalled();
  });
});

describe("DeactivateButton", () => {
  it("requires a reason before deactivating and refreshes", async () => {
    const user = userEvent.setup();
    render(<DeactivateButton id="a1" name="เงินสดย่อย" />);

    await user.click(screen.getByRole("button", { name: "ปิดใช้งานบัญชี เงินสดย่อย" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการปิดใช้งาน" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ไม่ใช้งานแล้ว");
    await user.click(confirm);
    await waitFor(() => expect(mocks.deactivateFinancialAccountAction).toHaveBeenCalledWith({ id: "a1", reason: "ไม่ใช้งานแล้ว" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });
});
