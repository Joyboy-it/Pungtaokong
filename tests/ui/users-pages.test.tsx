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
  setUsernameAction: vi.fn(),
  unlinkLineAction: vi.fn(),
  issueLineLinkInviteAction: vi.fn(),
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
vi.mock("@/app/(app)/app/guard", () => ({ requirePageActor: mocks.requireActor }));
vi.mock("@/modules/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/identity")>()),
  listUsers: mocks.listUsers,
}));
vi.mock("@/app/(app)/app/(guarded)/settings/users/actions", () => ({
  assignRolesAction: mocks.assignRolesAction,
  resetPasswordAction: mocks.resetPasswordAction,
  createUserAction: mocks.createUserAction,
  setUsernameAction: mocks.setUsernameAction,
  unlinkLineAction: mocks.unlinkLineAction,
  issueLineLinkInviteAction: mocks.issueLineLinkInviteAction,
}));

import UsersPage from "@/app/(app)/app/(guarded)/settings/users/page";
import EditUserPage from "@/app/(app)/app/(guarded)/settings/users/[id]/page";
import NewUserPage from "@/app/(app)/app/(guarded)/settings/users/new/page";
import { NewUserForm } from "@/app/(app)/app/(guarded)/settings/users/new/NewUserForm";
import { RoleEditor } from "@/app/(app)/app/(guarded)/settings/users/[id]/RoleEditor";

const USER = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "สมชาย ใจดี",
  email: "somchai@example.test",
  username: "somchai",
  lineLinked: false,
  lineDisplayName: null,
  roles: [] as { role: "approver"; approverTier: number | null }[],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assignRolesAction.mockResolvedValue({ ok: true });
  mocks.resetPasswordAction.mockResolvedValue({ ok: true });
  mocks.createUserAction.mockResolvedValue({ ok: true, userId: "new-id" });
  mocks.setUsernameAction.mockResolvedValue({ ok: true });
  mocks.unlinkLineAction.mockResolvedValue({ ok: true });
  mocks.issueLineLinkInviteAction.mockResolvedValue({
    ok: true,
    url: "https://pungtaokong.com/line-link/invite-token",
  });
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

  it("a system_admin sees rows with role badges", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.listUsers.mockResolvedValue([
      { ...USER, lineLinked: true, lineDisplayName: "ชื่อในไลน์", lineUserId: "U-hidden-line-id", roles: [{ role: "approver", approverTier: 2 }], createdAt: new Date() },
      { id: "2", name: "สมหญิง", email: "somying@example.test", username: "somying", lineLinked: false, roles: [], createdAt: new Date() },
    ]);
    render(await UsersPage());

    expect(screen.getByRole("link", { name: "เพิ่มผู้ใช้" }).getAttribute("href")).toBe("/app/settings/users/new");
    const row = screen.getByRole("link", { name: /สมชาย ใจดี/ });
    expect(row.getAttribute("href")).toBe(`/app/settings/users/${USER.id}`);
    expect(row.textContent).toContain("somchai");
    expect(row.textContent).toContain("ผู้อนุมัติ ระดับ 2");
    expect(row.textContent).toContain("ผูก LINE แล้ว");
    expect(row.textContent).toContain("ชื่อในไลน์");
    expect(row.textContent).not.toContain("U-hidden-line-id");
    expect(row.textContent).not.toContain("ยืนยันตัวตนสองชั้น");
    const other = screen.getByRole("link", { name: /สมหญิง/ });
    expect(other.textContent).toContain("ยังไม่มีบทบาท");
    expect(other.textContent).toContain("ยังไม่ได้ผูก LINE");
  });

  it("filters users by search query, LINE status, and role", async () => {
    const user = userEvent.setup();
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.listUsers.mockResolvedValue([
      { ...USER, lineLinked: true, roles: [{ role: "maker", approverTier: null }], createdAt: new Date() },
      { id: "2", name: "สมหญิง", email: "somying@example.test", username: "somying", lineLinked: false, roles: [], createdAt: new Date() },
    ]);
    render(await UsersPage());

    await user.selectOptions(screen.getByLabelText("กรองตามสถานะ LINE"), "linked");
    expect(screen.getByRole("link", { name: /สมชาย ใจดี/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /สมหญิง/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "ทั้งหมด" }));
    expect(screen.getByRole("link", { name: /สมหญิง/ })).toBeTruthy();

    await user.type(screen.getByLabelText("ค้นหาชื่อผู้ใช้ หรืออีเมล"), "somying");
    expect(screen.getByRole("link", { name: /สมหญิง/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /สมชาย ใจดี/ })).toBeNull();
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
    await user.type(screen.getByLabelText("ชื่อผู้ใช้"), "somsri");
    await user.type(screen.getByLabelText("อีเมล"), "somsri@example.test");
    await user.type(screen.getByLabelText("รหัสผ่านเริ่มต้น"), "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ใช้" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app/settings/users/new-id"));
    expect(mocks.createUserAction).toHaveBeenCalledWith({
      name: "สมศรี",
      username: "somsri",
      email: "somsri@example.test",
      password: "a-long-enough-password",
    });
  });

  it("shows the plain Thai message from the action and keeps the typed values", async () => {
    const user = userEvent.setup();
    mocks.createUserAction.mockResolvedValueOnce({ ok: false, message: "อีเมลนี้ถูกใช้แล้ว กรุณาใช้อีเมลอื่น" });
    render(<NewUserForm />);
    await user.type(screen.getByLabelText("ชื่อ-นามสกุล"), "สมศรี");
    await user.type(screen.getByLabelText("ชื่อผู้ใช้"), "somsri");
    await user.type(screen.getByLabelText("อีเมล"), "dup@example.test");
    await user.type(screen.getByLabelText("รหัสผ่านเริ่มต้น"), "a-long-enough-password");
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ใช้" }));

    expect((await screen.findByRole("alert")).textContent).toContain("อีเมลนี้ถูกใช้แล้ว");
    expect((screen.getByLabelText("อีเมล") as HTMLInputElement).value).toBe("dup@example.test");
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("RoleEditor", () => {
  it("does not offer the approver role or a tier field", () => {
    render(<RoleEditor user={USER} />);
    expect(screen.queryByRole("checkbox", { name: /ผู้อนุมัติ/ })).toBeNull();
    expect(screen.queryByLabelText("ระดับผู้อนุมัติ")).toBeNull();
  });

  it("saving roles opens the confirm dialog naming the user and every chosen role, and requires a reason", async () => {
    const user = userEvent.setup();
    render(<RoleEditor user={USER} />);
    await user.click(screen.getByRole("checkbox", { name: /ผู้บันทึกรายการ/ }));
    await user.click(screen.getByRole("checkbox", { name: /ผู้ตรวจสอบ/ }));
    await user.click(screen.getByRole("button", { name: "บันทึกบทบาท" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("สมชาย ใจดี");
    expect(dialog.textContent).toContain("ผู้บันทึกรายการ");
    expect(dialog.textContent).toContain("ผู้ตรวจสอบ");
    expect(dialog.textContent).not.toContain("ผู้อนุมัติ");

    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการบันทึก" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "เริ่มงานใหม่");
    await user.click(confirm);

    await waitFor(() => expect(mocks.assignRolesAction).toHaveBeenCalledTimes(1));
    expect(mocks.assignRolesAction).toHaveBeenCalledWith({
      userId: USER.id,
      roles: [{ role: "maker" }, { role: "checker" }],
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
    expect(screen.queryByRole("checkbox", { name: /ผู้อนุมัติ/ })).toBeNull();
    expect((screen.getByRole("checkbox", { name: /กรรมการ/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText("ระดับผู้อนุมัติ")).toBeNull();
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

  it("unlinks LINE only after a reason, and never prints the LINE user id", async () => {
    const user = userEvent.setup();
    const secret = "U-secret-line-id";
    render(<RoleEditor user={{ ...USER, lineLinked: true, lineUserId: secret } as typeof USER} />);
    const card = screen.getByRole("heading", { name: "LINE" }).closest("section") as HTMLElement;
    expect(card.textContent).not.toContain(secret);

    await user.click(within(card).getByRole("button", { name: "ปลด LINE" }));
    expect(mocks.unlinkLineAction).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("เหตุผล"), "พ้นสภาพ");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันการปลด" }));

    await waitFor(() => expect(mocks.unlinkLineAction).toHaveBeenCalledTimes(1));
    expect(mocks.unlinkLineAction).toHaveBeenCalledWith({ userId: USER.id, reason: "พ้นสภาพ" });
  });

  it("shows that LINE is not linked and offers no unlink button", () => {
    render(<RoleEditor user={USER} />);
    const card = screen.getByRole("heading", { name: "LINE" }).closest("section") as HTMLElement;
    expect(card.textContent).toContain("ยังไม่ได้ผูก LINE");
    expect(within(card).queryByRole("button", { name: "ปลด LINE" })).toBeNull();
  });

  it("creates a LINE invite only after a reason, then shows the same address on the QR code", async () => {
    const user = userEvent.setup();
    render(<RoleEditor user={USER} />);
    const card = screen.getByRole("heading", { name: "LINE" }).closest("section") as HTMLElement;
    await user.click(within(card).getByRole("button", { name: "สร้างลิงก์ผูก LINE" }));
    const dialog = screen.getByRole("alertdialog");
    expect(mocks.issueLineLinkInviteAction).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการสร้างลิงก์" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "สแกนที่ทำงาน");
    await user.click(confirm);

    const url = "https://pungtaokong.com/line-link/invite-token";
    await waitFor(() => expect(mocks.issueLineLinkInviteAction).toHaveBeenCalledTimes(1));
    expect(mocks.issueLineLinkInviteAction).toHaveBeenCalledWith({ userId: USER.id, reason: "สแกนที่ทำงาน" });
    expect(within(card).getByText(url)).toBeTruthy();
    expect(within(card).getByRole("img", { name: "คิวอาร์ผูก LINE ของ สมชาย ใจดี" }).getAttribute("data-qr-value")).toBe(url);
    expect(card.textContent).not.toContain("U-secret-line-id");
  });
});

describe("edit user page", () => {
  it("names LINE in the page description", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.listUsers.mockResolvedValue([{ ...USER, lineLinked: false, createdAt: new Date() }]);
    render(await EditUserPage({ params: Promise.resolve({ id: USER.id }) }));
    expect(document.body.textContent).toContain("การผูก LINE");
  });
});
