// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInEmail: vi.fn(),
  signInUsername: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: { email: mocks.signInEmail, username: mocks.signInUsername },
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));
vi.mock("@/app/(app)/app/actions", () => ({
  setLanguageAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/i18n/actions", () => ({
  syncLanguageCookieAction: vi.fn(async () => {}),
  setPublicLanguageAction: vi.fn(async () => ({ ok: true })),
}));

import { LoginForm } from "@/app/(public)/login/LoginForm";

const never = () => new Promise<never>(() => {});

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, identifier = "a@b.co", password = "secret-password") {
  await user.type(screen.getByLabelText("ชื่อผู้ใช้"), identifier);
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
    await user.clear(screen.getByLabelText("ชื่อผู้ใช้"));
    await user.type(screen.getByLabelText("ชื่อผู้ใช้"), "unknown@b.co");
    await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบ" }));
    await waitFor(() => expect(mocks.signInEmail).toHaveBeenCalledTimes(2));
    const unknownEmail = (await screen.findByRole("alert")).textContent;

    expect(wrongPassword).toBeTruthy();
    expect(unknownEmail).toBe(wrongPassword);
    expect(wrongPassword).toContain("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง");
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

  it("has no fingerprint or face sign-in", () => {
    render(<LoginForm />);
    expect(screen.queryByRole("button", { name: /ลายนิ้วมือหรือใบหน้า/ })).toBeNull();
    expect(screen.getByLabelText("ชื่อผู้ใช้")).toBeTruthy();
    expect(screen.getByLabelText("รหัสผ่าน")).toBeTruthy();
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
    expect(screen.getByLabelText("ชื่อผู้ใช้").getAttribute("autocomplete")).toBe("username");
    const password = screen.getByLabelText("รหัสผ่าน");
    expect(password.getAttribute("autocomplete")).toBe("current-password");

    await user.click(password);
    await user.paste("pasted-secret-123");
    expect((password as HTMLInputElement).value).toBe("pasted-secret-123");
  });

  it("signs in with a short username, and uses email only when the value contains @", async () => {
    const user = userEvent.setup();
    mocks.signInUsername.mockResolvedValueOnce({ data: { user: {} }, error: null });
    render(<LoginForm />);
    await fillAndSubmit(user, "SomChai");
    await waitFor(() => expect(mocks.signInUsername).toHaveBeenCalledWith({ username: "SomChai", password: "secret-password" }));
    expect(mocks.signInEmail).not.toHaveBeenCalled();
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


