// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  changePassword: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    changePassword: mocks.changePassword,
  },
}));

import { SecurityPanel } from "@/app/(app)/app/account/security/SecurityPanel";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("SecurityPanel", () => {
  it("offers only a password change", () => {
    render(<SecurityPanel />);
    expect(screen.queryByRole("heading", { name: "การยืนยันตัวตนสองชั้น" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "ลายนิ้วมือหรือใบหน้า" })).toBeNull();
    expect(screen.getByRole("heading", { name: "เปลี่ยนรหัสผ่าน" })).toBeTruthy();
  });

  it("a password shorter than 10 characters shows the error before calling changePassword", async () => {
    const user = userEvent.setup();
    render(<SecurityPanel />);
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
    render(<SecurityPanel />);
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
    render(<SecurityPanel />);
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
