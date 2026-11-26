// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enable: vi.fn(),
  verifyTotp: vi.fn(),
  listUserPasskeys: vi.fn(),
  addPasskey: vi.fn(),
  changePassword: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    twoFactor: { enable: mocks.enable, verifyTotp: mocks.verifyTotp },
    passkey: { listUserPasskeys: mocks.listUserPasskeys, addPasskey: mocks.addPasskey },
    changePassword: mocks.changePassword,
  },
}));

import { SecurityPanel } from "@/app/(app)/app/account/security/SecurityPanel";

const SECRET = "JBSWY3DPEHPK3PXP";
const URI = `otpauth://totp/Pungtaokong:a@b.co?secret=${SECRET}&issuer=Pungtaokong`;
const never = () => new Promise<never>(() => {});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listUserPasskeys.mockResolvedValue({ data: [] });
  mocks.enable.mockResolvedValue({ data: { totpURI: URI, backupCodes: ["aaaa-1111", "bbbb-2222"] }, error: null });
  mocks.verifyTotp.mockResolvedValue({ data: { status: true }, error: null });
});
afterEach(cleanup);

const totpCard = () => screen.getByRole("heading", { name: "การยืนยันตัวตนสองชั้น" }).closest("section") as HTMLElement;

async function reachScanStep(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "เปิดการยืนยันตัวตนสองชั้น" }));
  await user.type(within(totpCard()).getByLabelText("รหัสผ่านปัจจุบัน"), "current-password");
  await user.click(screen.getByRole("button", { name: "ดำเนินการต่อ" }));
  await screen.findByLabelText("รหัส 6 หลักจากแอป");
}

describe("SecurityPanel", () => {
  it("shows the 2FA required banner when reason=2fa and not otherwise", () => {
    const { unmount } = render(<SecurityPanel twoFactorEnabled={false} reason="2fa" />);
    expect(screen.getByRole("status").textContent).toContain("ต้องเปิดการยืนยันตัวตนสองชั้น");
    unmount();
    render(<SecurityPanel twoFactorEnabled={false} />);
    expect(screen.queryByText(/ต้องเปิดการยืนยันตัวตนสองชั้น/)).toBeNull();
  });

  it("reports the current TOTP state", () => {
    const { unmount } = render(<SecurityPanel twoFactorEnabled={true} />);
    expect(screen.getByText("เปิดใช้งานแล้ว")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "เปิดการยืนยันตัวตนสองชั้น" })).toBeNull();
    unmount();
    render(<SecurityPanel twoFactorEnabled={false} />);
    expect(screen.getByText("ยังไม่ได้เปิดใช้งาน")).toBeTruthy();
  });

  it("TOTP setup shows the secret as selectable text next to the QR code", async () => {
    const user = userEvent.setup();
    const { container } = render(<SecurityPanel twoFactorEnabled={false} />);
    await reachScanStep(user);

    expect(mocks.enable).toHaveBeenCalledWith({ password: "current-password" });
    expect(container.querySelector("svg[role='img'], svg title")).toBeTruthy();
    const secret = screen.getByText(SECRET);
    expect(secret.tagName).toBe("CODE");
  });

  it("a wrong password at the start of setup shows a plain Thai error and does not continue", async () => {
    const user = userEvent.setup();
    mocks.enable.mockResolvedValueOnce({ data: null, error: { status: 400, message: "Invalid password" } });
    render(<SecurityPanel twoFactorEnabled={false} />);
    await user.click(screen.getByRole("button", { name: "เปิดการยืนยันตัวตนสองชั้น" }));
    await user.type(within(totpCard()).getByLabelText("รหัสผ่านปัจจุบัน"), "nope-nope-nope");
    await user.click(screen.getByRole("button", { name: "ดำเนินการต่อ" }));

    const field = within(totpCard()).getByLabelText("รหัสผ่านปัจจุบัน");
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(document.body.textContent).toContain("รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง");
    expect(document.body.textContent).not.toContain("Invalid password");
    expect(screen.queryByLabelText("รหัส 6 หลักจากแอป")).toBeNull();
  });

  it("entering a wrong code shows the plain Thai error under the field and keeps the typed digits", async () => {
    const user = userEvent.setup();
    mocks.verifyTotp.mockResolvedValueOnce({ data: null, error: { status: 400, message: "INVALID_CODE" } });
    render(<SecurityPanel twoFactorEnabled={false} />);
    await reachScanStep(user);

    await user.type(screen.getByLabelText("รหัส 6 หลักจากแอป"), "123456");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));

    const field = (await screen.findByLabelText("รหัส 6 หลักจากแอป")) as HTMLInputElement;
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(field.value).toBe("123456");
    const errorId = field.getAttribute("aria-describedby")?.split(" ")[0] ?? "";
    expect(document.getElementById(errorId)?.textContent).toContain("รหัส 6 หลักไม่ถูกต้องหรือหมดอายุ");
    expect(document.body.textContent).not.toContain("INVALID_CODE");
    expect(screen.queryByText("aaaa-1111")).toBeNull();
  });

  it("the backup codes screen needs the confirm button before the panel returns to the status view", async () => {
    const user = userEvent.setup();
    render(<SecurityPanel twoFactorEnabled={false} />);
    await reachScanStep(user);
    await user.type(screen.getByLabelText("รหัส 6 หลักจากแอป"), "123456");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));

    expect(await screen.findByText("aaaa-1111")).toBeTruthy();
    expect(screen.getByText("bbbb-2222")).toBeTruthy();
    expect(screen.getByRole("button", { name: "คัดลอกรหัสสำรอง" })).toBeTruthy();
    expect(screen.queryByText("เปิดใช้งานแล้ว")).toBeNull();

    await user.click(screen.getByRole("button", { name: "ฉันเก็บรหัสสำรองแล้ว" }));
    expect(screen.getByText("เปิดใช้งานแล้ว")).toBeTruthy();
    expect(screen.queryByText("aaaa-1111")).toBeNull();
  });

  it("add passkey calls addPasskey once even when clicked twice quickly", async () => {
    const user = userEvent.setup();
    mocks.addPasskey.mockImplementation(never);
    render(<SecurityPanel twoFactorEnabled={true} />);
    const button = screen.getByRole("button", { name: "เพิ่มลายนิ้วมือหรือใบหน้าบนเครื่องนี้" });
    await user.dblClick(button);
    expect(mocks.addPasskey).toHaveBeenCalledTimes(1);
  });

  it("lists registered passkeys with a Thai date", async () => {
    mocks.listUserPasskeys.mockResolvedValue({
      data: [{ id: "p1", name: "โทรศัพท์ของฉัน", createdAt: "2026-11-26T05:00:00.000Z" }],
    });
    render(<SecurityPanel twoFactorEnabled={true} />);
    expect(await screen.findByText(/โทรศัพท์ของฉัน · เพิ่มเมื่อ 26 พ.ย. 2569/)).toBeTruthy();
  });

  it("a password shorter than 10 characters shows the error before calling changePassword", async () => {
    const user = userEvent.setup();
    render(<SecurityPanel twoFactorEnabled={true} />);
    const card = screen.getByRole("heading", { name: "เปลี่ยนรหัสผ่าน" }).closest("section") as HTMLElement;
    await user.type(within(card).getByLabelText("รหัสผ่านปัจจุบัน"), "current-password");
    await user.type(within(card).getByLabelText("รหัสผ่านใหม่"), "short");
    await user.click(within(card).getByRole("button", { name: "เปลี่ยนรหัสผ่าน" }));

    expect(within(card).getByLabelText("รหัสผ่านใหม่").getAttribute("aria-invalid")).toBe("true");
    expect(card.textContent).toContain("ต้องยาวอย่างน้อย 10 ตัวอักษร");
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it("a successful change signs out other sessions and shows a persistent success banner", async () => {
    const user = userEvent.setup();
    mocks.changePassword.mockResolvedValueOnce({ data: {}, error: null });
    render(<SecurityPanel twoFactorEnabled={true} />);
    const card = screen.getByRole("heading", { name: "เปลี่ยนรหัสผ่าน" }).closest("section") as HTMLElement;
    await user.type(within(card).getByLabelText("รหัสผ่านปัจจุบัน"), "current-password");
    await user.type(within(card).getByLabelText("รหัสผ่านใหม่"), "a-much-longer-password");
    await user.click(within(card).getByRole("button", { name: "เปลี่ยนรหัสผ่าน" }));

    await waitFor(() => expect(within(card).getByRole("status").textContent).toContain("เปลี่ยนรหัสผ่านแล้ว"));
    expect(mocks.changePassword).toHaveBeenCalledWith({
      currentPassword: "current-password",
      newPassword: "a-much-longer-password",
      revokeOtherSessions: true,
    });
    expect((within(card).getByLabelText("รหัสผ่านใหม่") as HTMLInputElement).value).toBe("");
  });

  it("a wrong current password is reported under that field", async () => {
    const user = userEvent.setup();
    mocks.changePassword.mockResolvedValueOnce({ data: null, error: { status: 400, message: "Invalid password" } });
    render(<SecurityPanel twoFactorEnabled={true} />);
    const card = screen.getByRole("heading", { name: "เปลี่ยนรหัสผ่าน" }).closest("section") as HTMLElement;
    await user.type(within(card).getByLabelText("รหัสผ่านปัจจุบัน"), "wrong-password");
    await user.type(within(card).getByLabelText("รหัสผ่านใหม่"), "a-much-longer-password");
    await user.click(within(card).getByRole("button", { name: "เปลี่ยนรหัสผ่าน" }));

    await waitFor(() =>
      expect(within(card).getByLabelText("รหัสผ่านปัจจุบัน").getAttribute("aria-invalid")).toBe("true"),
    );
    expect(card.textContent).not.toContain("Invalid password");
  });
});
