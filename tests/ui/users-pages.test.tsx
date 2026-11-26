// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  listUsers: vi.fn(),
  assignRolesAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  createUserAction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  listUsers: mocks.listUsers,
}));
vi.mock("@/app/(app)/app/(guarded)/settings/users/actions", () => ({
  assignRolesAction: mocks.assignRolesAction,
  resetPasswordAction: mocks.resetPasswordAction,
  createUserAction: mocks.createUserAction,
}));

import UsersPage from "@/app/(app)/app/(guarded)/settings/users/page";
import NewUserPage from "@/app/(app)/app/(guarded)/settings/users/new/page";
import { NewUserForm } from "@/app/(app)/app/(guarded)/settings/users/new/NewUserForm";
import { RoleEditor } from "@/app/(app)/app/(guarded)/settings/users/[id]/RoleEditor";

const USER = { id: "11111111-1111-4111-8111-111111111111", name: "สมชาย ใจดี", email: "somchai@example.test", roles: [] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assignRolesAction.mockResolvedValue({ ok: true });
  mocks.resetPasswordAction.mockResolvedValue({ ok: true });
  mocks.createUserAction.mockResolvedValue({ ok: true, userId: "new-id" });
});
afterEach(cleanup);

describe("users list page", () => {
  it("a non system_admin sees the no-permission message instead of the user list", async () => {
    mocks.requireActor.mockResolvedValue({ id: "u", roles: ["maker"] });
    render(await UsersPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์จัดการผู้ใช้");
    expect(screen.queryByText(USER.email)).toBeNull();
    expect(mocks.listUsers).not.toHaveBeenCalled();
  });

  it("a system_admin sees rows with role badges and two-factor status", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.listUsers.mockResolvedValue([
      { ...USER, roles: [{ role: "approver", approverTier: 2 }], twoFactorEnabled: true, createdAt: new Date() },
      { id: "2", name: "สมหญิง", email: "somying@example.test", roles: [], twoFactorEnabled: false, createdAt: new Date() },
    ]);
    render(await UsersPage());

    expect(screen.getByRole("link", { name: "เพิ่มผู้ใช้" }).getAttribute("href")).toBe("/app/settings/users/new");
    const row = screen.getByRole("link", { name: /สมชาย ใจดี/ });
    expect(row.getAttribute("href")).toBe(`/app/settings/users/${USER.id}`);
    expect(row.textContent).toContain("ผู้อนุมัติ ระดับ 2");
    expect(row.textContent).toContain("เปิดการยืนยันตัวตนสองชั้นแล้ว");
    expect(screen.getByRole("link", { name: /สมหญิง/ }).textContent).toContain("ยังไม่มีบทบาท");
  });

  it("the new-user page is also closed to a non system_admin", async () => {
    mocks.requireActor.mockResolvedValue({ id: "u", roles: ["board"] });
    render(await NewUserPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์จัดการผู้ใช้");
  });
});

describe("NewUserForm", () => {
  it("validates before calling the action and then goes to the role page of the new user", async () => {
    const user = userEvent.setup();
    render(<NewUserForm />);
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ใช้" }));
    expect(mocks.createUserAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("รหัสผ่านเริ่มต้น").getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ชื่อ-นามสกุล")));

    await user.type(screen.getByLabelText("ชื่อ-นามสกุล"), "สมศรี");
    await user.type(screen.getByLabelText("อีเมล"), "somsri@example.test");
    await user.type(screen.getByLabelText("รหัสผ่านเริ่มต้น"), "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ใช้" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app/settings/users/new-id"));
    expect(mocks.createUserAction).toHaveBeenCalledWith({
      name: "สมศรี",
      email: "somsri@example.test",
      password: "a-long-enough-password",
    });
  });

  it("shows the plain Thai message from the action and keeps the typed values", async () => {
    const user = userEvent.setup();
    mocks.createUserAction.mockResolvedValueOnce({ ok: false, message: "อีเมลนี้ถูกใช้แล้ว กรุณาใช้อีเมลอื่น" });
    render(<NewUserForm />);
    await user.type(screen.getByLabelText("ชื่อ-นามสกุล"), "สมศรี");
    await user.type(screen.getByLabelText("อีเมล"), "dup@example.test");
    await user.type(screen.getByLabelText("รหัสผ่านเริ่มต้น"), "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ใช้" }));

    expect((await screen.findByRole("alert")).textContent).toContain("อีเมลนี้ถูกใช้แล้ว");
    expect((screen.getByLabelText("อีเมล") as HTMLInputElement).value).toBe("dup@example.test");
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("RoleEditor", () => {
  it("choosing approver without a tier blocks saving and shows the error under the tier field", async () => {
    const user = userEvent.setup();
    render(<RoleEditor user={USER} />);
    await user.click(screen.getByRole("checkbox", { name: /ผู้อนุมัติ/ }));
    await user.click(screen.getByRole("button", { name: "บันทึกบทบาท" }));

    const tier = screen.getByLabelText("ระดับผู้อนุมัติ");
    expect(tier.getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.assignRolesAction).not.toHaveBeenCalled();
  });

  it("saving roles opens the confirm dialog naming the user and every chosen role, and requires a reason", async () => {
    const user = userEvent.setup();
    render(<RoleEditor user={USER} />);
    await user.click(screen.getByRole("checkbox", { name: /ผู้บันทึกรายการ/ }));
    await user.click(screen.getByRole("checkbox", { name: /ผู้อนุมัติ/ }));
    await user.type(screen.getByLabelText("ระดับผู้อนุมัติ"), "2");
    await user.click(screen.getByRole("button", { name: "บันทึกบทบาท" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("สมชาย ใจดี");
    expect(dialog.textContent).toContain("ผู้บันทึกรายการ");
    expect(dialog.textContent).toContain("ผู้อนุมัติ ระดับ 2");
    expect(dialog.textContent).not.toContain("ผู้ตรวจสอบ");

    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการบันทึก" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "เริ่มงานใหม่");
    await user.click(confirm);

    await waitFor(() => expect(mocks.assignRolesAction).toHaveBeenCalledTimes(1));
    expect(mocks.assignRolesAction).toHaveBeenCalledWith({
      userId: USER.id,
      roles: [{ role: "maker" }, { role: "approver", approverTier: 2 }],
      reason: "เริ่มงานใหม่",
    });
    expect((await screen.findByRole("status")).textContent).toContain("บันทึกบทบาทแล้ว");
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("starts from the user's current roles and tier", () => {
    render(
      <RoleEditor
        user={{ ...USER, roles: [{ role: "checker", approverTier: null }, { role: "approver", approverTier: 3 }] }}
      />,
    );
    expect((screen.getByRole("checkbox", { name: /ผู้ตรวจสอบ/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /ผู้อนุมัติ/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /กรรมการ/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText("ระดับผู้อนุมัติ") as HTMLInputElement).value).toBe("3");
  });

  it("shows the message from the action when saving is refused and keeps the page editable", async () => {
    const user = userEvent.setup();
    mocks.assignRolesAction.mockResolvedValueOnce({ ok: false, message: "ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งคนเสมอ" });
    render(<RoleEditor user={USER} />);
    await user.click(screen.getByRole("button", { name: "บันทึกบทบาท" }));
    await user.type(screen.getByLabelText("เหตุผล"), "ทดสอบ");
    await user.click(screen.getByRole("button", { name: "ยืนยันการบันทึก" }));

    expect((await screen.findByRole("alert")).textContent).toContain("ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งคนเสมอ");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("resetting a password checks the length, then needs a reason in the confirm dialog", async () => {
    const user = userEvent.setup();
    render(<RoleEditor user={USER} />);
    const card = screen.getByRole("heading", { name: "รหัสผ่าน" }).closest("section") as HTMLElement;

    await user.type(within(card).getByLabelText("รหัสผ่านใหม่"), "short");
    await user.click(within(card).getByRole("button", { name: "ตั้งรหัสผ่านใหม่" }));
    expect(within(card).getByLabelText("รหัสผ่านใหม่").getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.clear(within(card).getByLabelText("รหัสผ่านใหม่"));
    await user.type(within(card).getByLabelText("รหัสผ่านใหม่"), "a-long-enough-password");
    await user.click(within(card).getByRole("button", { name: "ตั้งรหัสผ่านใหม่" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("สมชาย ใจดี");
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ผู้ใช้ลืมรหัสผ่าน");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันการตั้งรหัสผ่าน" }));

    await waitFor(() => expect(mocks.resetPasswordAction).toHaveBeenCalledTimes(1));
    expect(mocks.resetPasswordAction).toHaveBeenCalledWith({
      userId: USER.id,
      newPassword: "a-long-enough-password",
      reason: "ผู้ใช้ลืมรหัสผ่าน",
    });
    await waitFor(() => expect(within(card).getByRole("status").textContent).toContain("ตั้งรหัสผ่านใหม่ให้"));
    expect((within(card).getByLabelText("รหัสผ่านใหม่") as HTMLInputElement).value).toBe("");
  });
});
