// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  signInPasskey: vi.fn(),
  verifyTotp: vi.fn(),
  verifyBackupCode: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: { email: mocks.signInEmail, passkey: mocks.signInPasskey },
    twoFactor: { verifyTotp: mocks.verifyTotp, verifyBackupCode: mocks.verifyBackupCode },
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));

import { LoginForm } from "@/app/(public)/login/LoginForm";

const never = () => new Promise<never>(() => {});

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, email = "a@b.co", password = "secret-password") {
  await user.type(screen.getByLabelText("อีเมล"), email);
  await user.type(screen.getByLabelText("รหัสผ่าน"), password);
  await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("LoginForm", () => {
  it("shows the identical message for a wrong password and an unknown email", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    mocks.signInEmail.mockResolvedValueOnce({ data: null, error: { status: 401, message: "Invalid email or password" } });
    await fillAndSubmit(user, "known@b.co");
    const wrongPassword = (await screen.findByRole("alert")).textContent;

    mocks.signInEmail.mockResolvedValueOnce({ data: null, error: { status: 400, message: "User not found" } });
    await user.clear(screen.getByLabelText("อีเมล"));
    await user.type(screen.getByLabelText("อีเมล"), "unknown@b.co");
    await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    await waitFor(() => expect(mocks.signInEmail).toHaveBeenCalledTimes(2));
    const unknownEmail = (await screen.findByRole("alert")).textContent;

    expect(wrongPassword).toBeTruthy();
    expect(unknownEmail).toBe(wrongPassword);
    expect(wrongPassword).toContain("อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง");
  });

  it("shows a one-time-code numeric field when a TOTP challenge is returned", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    render(<LoginForm />);
    await fillAndSubmit(user);

    const field = await screen.findByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน");
    expect(field.getAttribute("autocomplete")).toBe("one-time-code");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(screen.getByRole("button", { name: "ยืนยันรหัส" })).toBeTruthy();
  });

  it("disables the button while submitting and ignores a second click", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockImplementation(never);
    render(<LoginForm />);
    await fillAndSubmit(user);

    const button = screen.getByRole("button", { name: "เข้าสู่ระบบ" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await user.click(button);
    await user.click(button);
    expect(mocks.signInEmail).toHaveBeenCalledTimes(1);
  });

  it("keeps the typed email and shows the invalid code message under the field", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    mocks.verifyTotp.mockResolvedValueOnce({ data: null, error: { status: 401, message: "Invalid code" } });
    render(<LoginForm />);
    await fillAndSubmit(user, "keep@b.co");

    await user.type(await screen.findByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน"), "123456");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));

    const field = screen.getByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน");
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    const errorId = field.getAttribute("aria-describedby")?.split(" ")[0] ?? "";
    expect(document.getElementById(errorId)?.textContent).toMatch(/รหัส 6 หลักไม่ถูกต้องหรือหมดอายุ/);
    expect(screen.getByText(/keep@b\.co/)).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("lets a user whose phone is lost sign in with a backup code instead", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    mocks.verifyBackupCode.mockResolvedValueOnce({ data: {}, error: null });
    render(<LoginForm />);
    await fillAndSubmit(user);

    await user.click(await screen.findByRole("button", { name: /ใช้รหัสสำรองแทน/ }));
    const field = screen.getByLabelText("รหัสสำรอง") as HTMLInputElement;
    expect(field.getAttribute("maxlength")).toBeNull();
    await user.type(field, "abcde-12345");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));

    await waitFor(() => expect(mocks.verifyBackupCode).toHaveBeenCalledWith({ code: "abcde-12345" }));
    expect(mocks.verifyTotp).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app"));
  });

  it("a wrong backup code shows the backup-specific message and the user can go back to the app code", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    mocks.verifyBackupCode.mockResolvedValueOnce({ data: null, error: { status: 401 } });
    render(<LoginForm />);
    await fillAndSubmit(user);
    await user.click(await screen.findByRole("button", { name: /ใช้รหัสสำรองแทน/ }));
    await user.type(screen.getByLabelText("รหัสสำรอง"), "wrong-code");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));

    const field = screen.getByLabelText("รหัสสำรอง");
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(document.body.textContent).toContain("รหัสสำรองไม่ถูกต้องหรือเคยใช้ไปแล้ว");

    await user.click(screen.getByRole("button", { name: "ใช้รหัสจากแอปแทน" }));
    expect(screen.getByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน")).toBeTruthy();
  });

  it("moves focus to the code field after a wrong code", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    mocks.verifyTotp.mockResolvedValueOnce({ data: null, error: { status: 401 } });
    render(<LoginForm />);
    await fillAndSubmit(user);
    await user.type(await screen.findByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน"), "000000");
    await user.click(screen.getByRole("button", { name: "ยืนยันรหัส" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("รหัส 6 หลักจากแอปยืนยันตัวตน")),
    );
  });

  it("shows the passkey message on failure and leaves the password option visible", async () => {
    const user = userEvent.setup();
    mocks.signInPasskey.mockResolvedValueOnce({ data: null, error: { status: 400, code: "AUTH_CANCELLED" } });
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้า" }));

    expect((await screen.findByRole("alert")).textContent).toContain("เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้าไม่สำเร็จ");
    expect(screen.getByLabelText("อีเมล")).toBeTruthy();
    expect(screen.getByLabelText("รหัสผ่าน")).toBeTruthy();
    const passkeyButton = screen.getByRole("button", { name: "เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้า" });
    expect((passkeyButton as HTMLButtonElement).disabled).toBe(false);
  });

  it("the show password button toggles the input type and has a text label", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    const input = screen.getByLabelText("รหัสผ่าน");
    expect(input.getAttribute("type")).toBe("password");

    await user.click(screen.getByRole("button", { name: "แสดงรหัสผ่าน" }));
    expect(input.getAttribute("type")).toBe("text");
    await user.click(screen.getByRole("button", { name: "ซ่อนรหัสผ่าน" }));
    expect(input.getAttribute("type")).toBe("password");
  });

  it("uses the right autocomplete hints and allows pasting", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    expect(screen.getByLabelText("อีเมล").getAttribute("autocomplete")).toBe("username");
    const password = screen.getByLabelText("รหัสผ่าน");
    expect(password.getAttribute("autocomplete")).toBe("current-password");

    await user.click(password);
    await user.paste("pasted-secret-123");
    expect((password as HTMLInputElement).value).toBe("pasted-secret-123");
  });

  it("navigates to /app after a successful sign-in", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: { user: {} }, error: null });
    render(<LoginForm />);
    await fillAndSubmit(user);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app"));
  });

  it("explains a rate limit and a lost connection without blaming the credentials", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValueOnce({ data: null, error: { status: 429 } });
    render(<LoginForm />);
    await fillAndSubmit(user);
    expect((await screen.findByRole("alert")).textContent).toContain("บ่อยเกินไป");

    mocks.signInEmail.mockRejectedValueOnce(new Error("Failed to fetch"));
    await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("เชื่อมต่อไม่ได้"));
  });
});


