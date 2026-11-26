// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  refresh: vi.fn(),
  createFinancialAccountAction: vi.fn(),
  deactivateFinancialAccountAction: vi.fn(),
  createPurposeAction: vi.fn(),
  deactivatePurposeAction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn(), replace: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/app/(app)/app/(guarded)/treasury/actions", () => ({
  createFinancialAccountAction: mocks.createFinancialAccountAction,
  deactivateFinancialAccountAction: mocks.deactivateFinancialAccountAction,
  createPurposeAction: mocks.createPurposeAction,
  deactivatePurposeAction: mocks.deactivatePurposeAction,
}));

import TreasuryPage from "@/app/(app)/app/(guarded)/treasury/page";
import { AccountForm } from "@/app/(app)/app/(guarded)/treasury/AccountForm";
import { PurposeForm } from "@/app/(app)/app/(guarded)/treasury/PurposeForm";
import { DeactivateButton } from "@/app/(app)/app/(guarded)/treasury/DeactivateButton";
import { prisma } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { disconnect } from "../helpers/db";
import { FINANCE, putMoney } from "../helpers/treasury";

class RolledBack extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      await fn(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

const tag = () => randomUUID().slice(0, 8);
const as = (roles: Actor["roles"], approverTier?: number): Actor => ({ id: randomUUID(), roles, ...(approverTier ? { approverTier } : {}) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createFinancialAccountAction.mockResolvedValue({ ok: true });
  mocks.createPurposeAction.mockResolvedValue({ ok: true });
  mocks.deactivateFinancialAccountAction.mockResolvedValue({ ok: true });
  mocks.deactivatePurposeAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

/** สร้างข้อมูลทดสอบในธุรกรรมที่ย้อนกลับ แล้วเรนเดอร์หน้าด้วยผู้ใช้ที่ระบุ */
async function renderAs(actor: Actor, seed?: (tx: Tx) => Promise<void>) {
  mocks.requireActor.mockResolvedValue(actor);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    await seed?.(tx);
    render(await TreasuryPage());
  });
}

describe("treasury page", () => {
  it("shows the no-permission banner to system_admin alone and reads nothing", async () => {
    await renderAs(as(["system_admin"]));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("maker sees purpose names without amounts and no management forms", async () => {
    const name = `โครงการ ${tag()}`;
    await renderAs(as(["maker"]), async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name });
      await putMoney(tx, { financialAccountId: (await treasury.createFinancialAccount(tx, FINANCE, { name: `บัญชี ${tag()}`, type: "cash" })).id, amount: "1234.50", purposeId: id });
    });
    const row = screen.getByText(name).closest("li") as HTMLElement;
    expect(row.textContent).not.toContain("บาท");
    expect(row.textContent).not.toContain("1,234.50");
    expect(screen.queryByRole("button", { name: "เพิ่มบัญชีเงิน" })).toBeNull();
    expect(screen.queryByRole("button", { name: "เพิ่มวัตถุประสงค์" })).toBeNull();
    expect(screen.getByRole("link", { name: "บันทึกยอดยกมา" })).toBeTruthy();
  });

  it("checker sees balances, committed and available amounts", async () => {
    const name = `โครงการ ${tag()}`;
    await renderAs(as(["checker"]), async (tx) => {
      const { id } = await treasury.createPurpose(tx, FINANCE, { name });
      await putMoney(tx, { financialAccountId: (await treasury.createFinancialAccount(tx, FINANCE, { name: `บัญชี ${tag()}`, type: "cash" })).id, amount: "1234.50", purposeId: id });
    });
    const row = screen.getByText(name).closest("li") as HTMLElement;
    expect(row.textContent).toContain("1,234.50");
    expect(screen.queryByRole("link", { name: "บันทึกยอดยกมา" })).toBeNull();
  });

  it("the account number is masked for a checker and full for finance_admin", async () => {
    const name = `ธนาคาร ${tag()}`;
    const seed = async (tx: Tx) => {
      await treasury.createFinancialAccount(tx, FINANCE, { name, type: "bank", bankName: "ธนาคารทดสอบ", accountNumber: "123-4-56789-0" });
    };
    await renderAs(as(["checker"]), seed);
    const masked = screen.getByText(name).closest("li") as HTMLElement;
    expect(masked.textContent).toContain("••••7890");
    expect(masked.textContent).not.toContain("123-4-56789-0");
    cleanup();

    await renderAs(FINANCE, seed);
    const full = screen.getByText(name).closest("li") as HTMLElement;
    expect(full.textContent).toContain("123-4-56789-0");
  });

  it("finance_admin gets the management forms, inactive rows show a badge and nobody gets a delete button", async () => {
    const live = `ใช้อยู่ ${tag()}`;
    const closed = `ปิดแล้ว ${tag()}`;
    await renderAs(FINANCE, async (tx) => {
      await treasury.createFinancialAccount(tx, FINANCE, { name: live, type: "cash" });
      const { id } = await treasury.createFinancialAccount(tx, FINANCE, { name: closed, type: "cash" });
      await treasury.deactivateFinancialAccount(tx, FINANCE, id, "ไม่ใช้แล้ว");
    });
    expect(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "เพิ่มวัตถุประสงค์" })).toBeTruthy();
    const closedRow = screen.getByText(closed).closest("li") as HTMLElement;
    expect(within(closedRow).getByText("ปิดใช้งาน")).toBeTruthy();
    expect(within(closedRow).queryByRole("button")).toBeNull();
    const liveRow = screen.getByText(live).closest("li") as HTMLElement;
    expect(within(liveRow).getByRole("button", { name: `ปิดใช้งานบัญชี ${live}` })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ลบ/ })).toBeNull();
  });
});

describe("AccountForm and PurposeForm", () => {
  it("a bank account asks for the bank name and validates before calling the action", async () => {
    const user = userEvent.setup();
    render(<AccountForm />);
    expect(screen.queryByLabelText("ชื่อธนาคาร")).toBeNull();
    await user.click(screen.getByRole("radio", { name: /ธนาคาร/ }));
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" }));
    expect(mocks.createFinancialAccountAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("ชื่อบัญชี").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("ชื่อธนาคาร").getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ชื่อบัญชี")));

    await user.type(screen.getByLabelText("ชื่อบัญชี"), "ออมทรัพย์");
    await user.type(screen.getByLabelText("ชื่อธนาคาร"), "ธนาคารทดสอบ");
    await user.type(screen.getByLabelText("เลขที่บัญชี"), "123-4-56789-0");
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" }));
    await waitFor(() =>
      expect(mocks.createFinancialAccountAction).toHaveBeenCalledWith({
        name: "ออมทรัพย์",
        type: "bank",
        bankName: "ธนาคารทดสอบ",
        accountNumber: "123-4-56789-0",
      }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("ออมทรัพย์");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("a cash account sends no bank fields and a failure keeps the typed text", async () => {
    const user = userEvent.setup();
    mocks.createFinancialAccountAction.mockResolvedValueOnce({ ok: false, message: "ชื่อนี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น" });
    render(<AccountForm />);
    await user.type(screen.getByLabelText("ชื่อบัญชี"), "เงินสดย่อย");
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชีเงิน" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ชื่อนี้ถูกใช้แล้ว");
    expect(mocks.createFinancialAccountAction).toHaveBeenCalledWith({ name: "เงินสดย่อย", type: "cash" });
    expect((screen.getByLabelText("ชื่อบัญชี") as HTMLInputElement).value).toBe("เงินสดย่อย");
  });

  it("the purpose form needs a name", async () => {
    const user = userEvent.setup();
    render(<PurposeForm />);
    await user.click(screen.getByRole("button", { name: "เพิ่มวัตถุประสงค์" }));
    expect(mocks.createPurposeAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("ชื่อวัตถุประสงค์").getAttribute("aria-invalid")).toBe("true");
    await user.type(screen.getByLabelText("ชื่อวัตถุประสงค์"), "ทุนการศึกษา");
    await user.type(screen.getByLabelText("คำอธิบาย (ไม่บังคับ)"), "ทุนนักเรียน");
    await user.click(screen.getByRole("button", { name: "เพิ่มวัตถุประสงค์" }));
    await waitFor(() =>
      expect(mocks.createPurposeAction).toHaveBeenCalledWith({ name: "ทุนการศึกษา", description: "ทุนนักเรียน" }),
    );
  });
});

describe("DeactivateButton", () => {
  it("needs a reason in the confirm dialog, then refreshes", async () => {
    const user = userEvent.setup();
    render(<DeactivateButton kind="purpose" id="p1" name="ทุนการศึกษา" />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานวัตถุประสงค์ ทุนการศึกษา" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการปิดใช้งาน" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "จบโครงการ");
    await user.click(confirm);
    await waitFor(() => expect(mocks.deactivatePurposeAction).toHaveBeenCalledWith({ id: "p1", reason: "จบโครงการ" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("shows the message from the action, such as a non-zero balance", async () => {
    const user = userEvent.setup();
    mocks.deactivateFinancialAccountAction.mockResolvedValueOnce({ ok: false, message: "ปิดใช้งานไม่ได้ เพราะยังมียอดคงเหลือ" });
    render(<DeactivateButton kind="account" id="a1" name="เงินสดย่อย" />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานบัญชี เงินสดย่อย" }));
    await user.type(screen.getByLabelText("เหตุผล"), "x");
    await user.click(screen.getByRole("button", { name: "ยืนยันการปิดใช้งาน" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ยังมียอดคงเหลือ");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

afterAll(async () => {
  await disconnect();
});
