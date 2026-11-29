// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  listAccounts: vi.fn(),
  listCategories: vi.fn(),
  createCategoryAction: vi.fn(),
  deactivateCategoryAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/ledger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/ledger")>()),
  ledger: { listAccounts: mocks.listAccounts },
}));
vi.mock("@/modules/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/settings")>()),
  settings: { listCategories: mocks.listCategories },
}));
vi.mock("@/app/(app)/app/(guarded)/settings/categories/actions", () => ({
  createCategoryAction: mocks.createCategoryAction,
  deactivateCategoryAction: mocks.deactivateCategoryAction,
}));

import CategoriesPage from "@/app/(app)/app/(guarded)/settings/categories/page";
import { CategoryForm } from "@/app/(app)/app/(guarded)/settings/categories/CategoryForm";
import { CategoryRow } from "@/app/(app)/app/(guarded)/settings/categories/CategoryRow";

const acc = (id: string, key: string, code: string, name: string, type: string, active = true) => ({
  id,
  key,
  code,
  name,
  type,
  active,
});
const ACCOUNTS = [
  acc("a1", "UTIL", "5020", "ค่าสาธารณูปโภค", "expense"),
  acc("a2", "OFFICE", "5010", "ค่าใช้จ่ายสำนักงาน", "expense"),
  acc("a3", "DON", "4020", "รายได้เงินบริจาค", "revenue"),
  acc("a4", "OLDREV", "4999", "รายได้เก่า", "revenue", false),
  acc("a5", "CASH", "1010", "เงินสด", "asset"),
];
const cat = (id: string, kind: string, name: string, parentId: string | null, accountId: string, active = true) => ({
  id,
  kind,
  name,
  parentId,
  accountId,
  active,
});
const EXPENSE = [
  cat("c1", "expense", "สาธารณูปโภค", null, "a1"),
  cat("c2", "expense", "ค่าไฟ", "c1", "a1"),
  cat("c3", "expense", "เลิกใช้", "c1", "a1", false),
];
const INCOME = [cat("c4", "income", "บริจาค", null, "a3")];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listAccounts.mockResolvedValue(ACCOUNTS);
  mocks.listCategories.mockImplementation(async (_tx: unknown, f: { kind: string }) =>
    f.kind === "income" ? INCOME : EXPENSE,
  );
  mocks.createCategoryAction.mockResolvedValue({ ok: true });
  mocks.deactivateCategoryAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("categories page", () => {
  it("closes the page to a finance_admin without reading anything", async () => {
    mocks.requireActor.mockResolvedValue({ id: "f", roles: ["finance_admin"] });
    render(await CategoriesPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์จัดการหมวดหมู่");
    expect(mocks.listCategories).not.toHaveBeenCalled();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it("shows income and expense sections with sub-categories under their parent, the linked account and the inactive badge", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    render(await CategoriesPage());

    const expense = screen.getByRole("region", { name: "รายจ่าย" });
    const rows = within(expense).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(rows.findIndex((t) => t.includes("สาธารณูปโภค") && t.includes("5020 ค่าสาธารณูปโภค"))).toBe(0);
    expect(rows[1]).toContain("ค่าไฟ");
    expect(rows[2]).toContain("เลิกใช้");
    expect(rows[2]).toContain("ปิดใช้งาน");
    expect(within(expense).getByText("หมวดที่ปิดใช้งาน 1 รายการ")).toBeTruthy();
    expect(within(expense).queryByRole("button", { name: "ปิดใช้งานหมวด เลิกใช้" })).toBeNull();

    cleanup();
    render(await CategoriesPage({ searchParams: Promise.resolve({ tab: "income" }) }));
    const income = screen.getByRole("region", { name: "รายรับ" });
    expect(within(income).getByText("บริจาค")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ลบ/ })).toBeNull();
  });
});

describe("CategoryForm", () => {
  const roots = [
    { id: "c1", kind: "expense" as const, name: "สาธารณูปโภค" },
    { id: "c4", kind: "income" as const, name: "บริจาค" },
  ];
  const accounts = ACCOUNTS.filter((a) => a.active).map(({ key, code, name, type }) => ({ key, code, name, type }));

  it("offers only expense accounts and expense main categories for an expense category", async () => {
    const user = userEvent.setup();
    render(<CategoryForm roots={roots} accounts={accounts as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    const accountSelect = screen.getByLabelText("บัญชีที่ผูก") as HTMLSelectElement;
    expect(Array.from(accountSelect.options).map((o) => o.textContent)).toEqual([
      "5010 ค่าใช้จ่ายสำนักงาน",
      "5020 ค่าสาธารณูปโภค",
    ]);
    const parentSelect = screen.getByLabelText("หมวดหลัก") as HTMLSelectElement;
    expect(Array.from(parentSelect.options).map((o) => o.textContent)).toEqual(["ไม่มี (เป็นหมวดหลัก)", "สาธารณูปโภค"]);
  });

  it("switching to income changes both lists, and the inactive revenue account is not offered", async () => {
    const user = userEvent.setup();
    render(<CategoryForm roots={roots} accounts={accounts as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await user.selectOptions(screen.getByLabelText("ชนิด"), "income");
    expect(Array.from((screen.getByLabelText("บัญชีที่ผูก") as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      "4020 รายได้เงินบริจาค",
    ]);
    expect(Array.from((screen.getByLabelText("หมวดหลัก") as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
      "ไม่มี (เป็นหมวดหลัก)",
      "บริจาค",
    ]);
  });

  it("validates the name, then sends the choice and clears the name on success", async () => {
    const user = userEvent.setup();
    render(<CategoryForm roots={roots} accounts={accounts as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await user.click(screen.getByRole("button", { name: "บันทึกหมวดหมู่" }));
    expect(mocks.createCategoryAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("ชื่อหมวดหมู่").getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ชื่อหมวดหมู่")));
    await user.type(screen.getByLabelText("ชื่อหมวดหมู่"), "ก");
    expect(screen.getByLabelText("ชื่อหมวดหมู่").getAttribute("aria-invalid")).toBeNull();
    await user.clear(screen.getByLabelText("ชื่อหมวดหมู่"));

    await user.type(screen.getByLabelText("ชื่อหมวดหมู่"), "ค่าน้ำ");
    await user.selectOptions(screen.getByLabelText("หมวดหลัก"), "c1");
    await user.selectOptions(screen.getByLabelText("บัญชีที่ผูก"), "UTIL");
    await user.click(screen.getByRole("button", { name: "บันทึกหมวดหมู่" }));

    await waitFor(() =>
      expect(mocks.createCategoryAction).toHaveBeenCalledWith({
        kind: "expense",
        name: "ค่าน้ำ",
        parentId: "c1",
        accountKey: "UTIL",
      }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("เพิ่มหมวดหมู่ ค่าน้ำ แล้ว");
    expect((screen.getByLabelText("ชื่อหมวดหมู่") as HTMLInputElement).value).toBe("");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the action's Thai message and keeps what was typed", async () => {
    const user = userEvent.setup();
    mocks.createCategoryAction.mockResolvedValueOnce({ ok: false, message: "มีหมวดหมู่ชื่อนี้อยู่แล้วในระดับเดียวกัน กรุณาใช้ชื่ออื่น" });
    render(<CategoryForm roots={roots} accounts={accounts as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await user.type(screen.getByLabelText("ชื่อหมวดหมู่"), "สาธารณูปโภค");
    await user.click(screen.getByRole("button", { name: "บันทึกหมวดหมู่" }));
    expect((await screen.findByRole("alert")).textContent).toContain("มีหมวดหมู่ชื่อนี้อยู่แล้ว");
    expect((screen.getByLabelText("ชื่อหมวดหมู่") as HTMLInputElement).value).toBe("สาธารณูปโภค");
  });

  it("with no usable account it says so, links to the chart only if allowed, and does not send", async () => {
    const user = userEvent.setup();
    const noExpense = accounts.filter((a) => a.type !== "expense");
    const { rerender } = render(<CategoryForm roots={roots} accounts={noExpense as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    expect(screen.queryByLabelText("บัญชีที่ผูก")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("ติดต่อผู้ดูแลการเงิน");
    expect(screen.queryByRole("link")).toBeNull();
    await user.type(screen.getByLabelText("ชื่อหมวดหมู่"), "ใหม่");
    await user.click(screen.getByRole("button", { name: "บันทึกหมวดหมู่" }));
    expect(mocks.createCategoryAction).not.toHaveBeenCalled();

    rerender(<CategoryForm roots={roots} accounts={noExpense as never} canManageChart />);
    expect(screen.getByRole("link", { name: "ไปเพิ่มบัญชีที่ผังบัญชี" }).getAttribute("href")).toBe("/app/settings/accounts");
  });

  it("a double click sends once", async () => {
    const user = userEvent.setup();
    let release: (value: { ok: true }) => void = () => undefined;
    mocks.createCategoryAction.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    render(<CategoryForm roots={roots} accounts={accounts as never} canManageChart={false} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await user.type(screen.getByLabelText("ชื่อหมวดหมู่"), "ใหม่");
    const button = screen.getByRole("button", { name: "บันทึกหมวดหมู่" });
    await user.click(button);
    await user.click(button);
    expect(mocks.createCategoryAction).toHaveBeenCalledTimes(1);
    release({ ok: true });
    await screen.findByRole("status");
  });
});

describe("CategoryRow", () => {
  const row = { id: "c2", name: "ค่าไฟ", active: true, accountLabel: "5020 ค่าสาธารณูปโภค", isChild: true };

  it("deactivating needs a reason in the confirm dialog, then refreshes", async () => {
    const user = userEvent.setup();
    render(<CategoryRow category={row} />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานหมวด ค่าไฟ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ค่าไฟ");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการปิดใช้งาน" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "รวมกับหมวดอื่น");
    await user.click(confirm);
    await waitFor(() => expect(mocks.deactivateCategoryAction).toHaveBeenCalledWith({ id: "c2", reason: "รวมกับหมวดอื่น" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("shows the action's message when it fails", async () => {
    const user = userEvent.setup();
    mocks.deactivateCategoryAction.mockResolvedValueOnce({ ok: false, message: "ไม่พบหมวดหมู่นี้ในระบบ" });
    render(<CategoryRow category={row} />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานหมวด ค่าไฟ" }));
    await user.type(screen.getByLabelText("เหตุผล"), "x");
    await user.click(screen.getByRole("button", { name: "ยืนยันการปิดใช้งาน" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ไม่พบหมวดหมู่นี้ในระบบ");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
