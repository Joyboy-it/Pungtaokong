// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  listAccounts: vi.fn(),
  createAccountAction: vi.fn(),
  deactivateAccountAction: vi.fn(),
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
vi.mock("@/app/(app)/app/(guarded)/settings/accounts/actions", () => ({
  createAccountAction: mocks.createAccountAction,
  deactivateAccountAction: mocks.deactivateAccountAction,
}));

import AccountsPage from "@/app/(app)/app/(guarded)/settings/accounts/page";
import { AccountForm } from "@/app/(app)/app/(guarded)/settings/accounts/AccountForm";
import { AccountRow } from "@/app/(app)/app/(guarded)/settings/accounts/AccountRow";

const CASH = { id: "1", key: "CASH", code: "1010", name: "เงินสด", type: "asset" as const, active: true };
const OLD = { id: "2", key: "OLD", code: "5999", name: "บัญชีเก่า", type: "expense" as const, active: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createAccountAction.mockResolvedValue({ ok: true });
  mocks.deactivateAccountAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("accounts page", () => {
  it("closes the page to system_admin without reading any account", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    render(await AccountsPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์จัดการผังบัญชี");
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it("lists accounts by type, keeps inactive ones with a badge and offers no delete", async () => {
    mocks.requireActor.mockResolvedValue({ id: "f", roles: ["finance_admin"] });
    mocks.listAccounts.mockResolvedValue([CASH, OLD]);
    render(await AccountsPage());

    const assets = screen.getByRole("heading", { name: "สินทรัพย์" }).closest("section") as HTMLElement;
    expect(within(assets).getByText("1010 เงินสด")).toBeTruthy();
    const expenses = screen.getByRole("heading", { name: "ค่าใช้จ่าย" }).closest("section") as HTMLElement;
    expect(within(expenses).getByText("5999 บัญชีเก่า")).toBeTruthy();
    expect(within(expenses).getByText("ปิดใช้งาน")).toBeTruthy();
    expect(within(expenses).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /ลบ/ })).toBeNull();
    expect(screen.getByRole("button", { name: "ปิดใช้งานบัญชี 1010 เงินสด" })).toBeTruthy();
  });
});

describe("AccountRow", () => {
  it("deactivating needs a reason in the confirm dialog, then refreshes", async () => {
    const user = userEvent.setup();
    render(<AccountRow account={CASH} />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานบัญชี 1010 เงินสด" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("1010 เงินสด");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการปิดใช้งาน" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ไม่ใช้แล้ว");
    await user.click(confirm);

    await waitFor(() => expect(mocks.deactivateAccountAction).toHaveBeenCalledWith({ key: "CASH", reason: "ไม่ใช้แล้ว" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("shows the message from the action and does not refresh", async () => {
    const user = userEvent.setup();
    mocks.deactivateAccountAction.mockResolvedValueOnce({ ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" });
    render(<AccountRow account={CASH} />);
    await user.click(screen.getByRole("button", { name: "ปิดใช้งานบัญชี 1010 เงินสด" }));
    await user.type(screen.getByLabelText("เหตุผล"), "x");
    await user.click(screen.getByRole("button", { name: "ยืนยันการปิดใช้งาน" }));
    expect((await screen.findByRole("alert")).textContent).toContain("คุณไม่มีสิทธิ์ทำรายการนี้");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("AccountForm", () => {
  it("validates before calling the action and focuses the first invalid field", async () => {
    const user = userEvent.setup();
    render(<AccountForm />);
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชี" }));
    expect(mocks.createAccountAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("รหัสบัญชี").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("ชื่อบัญชี").getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("รหัสบัญชี")));
    await user.type(screen.getByLabelText("รหัสบัญชี"), "1");
    expect(screen.getByLabelText("รหัสบัญชี").getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByLabelText("ชื่อบัญชี").getAttribute("aria-invalid")).toBe("true");
    await user.clear(screen.getByLabelText("รหัสบัญชี"));

    await user.type(screen.getByLabelText("รหัสบัญชี"), "bad code!");
    await user.type(screen.getByLabelText("ชื่อบัญชี"), "x");
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชี" }));
    expect(screen.getByLabelText("รหัสบัญชี").getAttribute("aria-invalid")).toBe("true");
    expect(mocks.createAccountAction).not.toHaveBeenCalled();
  });

  it("sends the trimmed values, clears the form and refreshes on success", async () => {
    const user = userEvent.setup();
    render(<AccountForm />);
    await user.type(screen.getByLabelText("รหัสบัญชี"), "1040");
    await user.type(screen.getByLabelText("ชื่อบัญชี"), "เงินฝากออมทรัพย์");
    await user.selectOptions(screen.getByLabelText("ประเภทบัญชี"), "asset");
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชี" }));

    await waitFor(() =>
      expect(mocks.createAccountAction).toHaveBeenCalledWith({ code: "1040", name: "เงินฝากออมทรัพย์", type: "asset" }),
    );
    expect((await screen.findByRole("status")).textContent).toContain("เพิ่มบัญชี 1040 เงินฝากออมทรัพย์ แล้ว");
    expect((screen.getByLabelText("รหัสบัญชี") as HTMLInputElement).value).toBe("");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the Thai message for a duplicate code and keeps the typed values", async () => {
    const user = userEvent.setup();
    mocks.createAccountAction.mockResolvedValueOnce({ ok: false, message: "รหัสบัญชีนี้ถูกใช้แล้ว กรุณาใช้รหัสอื่น" });
    render(<AccountForm />);
    await user.type(screen.getByLabelText("รหัสบัญชี"), "1010");
    await user.type(screen.getByLabelText("ชื่อบัญชี"), "ซ้ำ");
    await user.click(screen.getByRole("button", { name: "เพิ่มบัญชี" }));
    expect((await screen.findByRole("alert")).textContent).toContain("รหัสบัญชีนี้ถูกใช้แล้ว");
    expect((screen.getByLabelText("รหัสบัญชี") as HTMLInputElement).value).toBe("1010");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("a double click sends the request once", async () => {
    const user = userEvent.setup();
    let release: (value: { ok: true }) => void = () => undefined;
    mocks.createAccountAction.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    render(<AccountForm />);
    await user.type(screen.getByLabelText("รหัสบัญชี"), "1050");
    await user.type(screen.getByLabelText("ชื่อบัญชี"), "ทดสอบ");
    const button = screen.getByRole("button", { name: "เพิ่มบัญชี" });
    await user.click(button);
    await user.click(button);
    expect(mocks.createAccountAction).toHaveBeenCalledTimes(1);
    release({ ok: true });
    await screen.findByRole("status");
  });
});
