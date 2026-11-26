// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  getSession: vi.fn(),
  push: vi.fn(),
  setTextSizeAction: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: mocks.signOut, getSession: mocks.getSession },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => "/app",
}));
vi.mock("@/app/(app)/app/actions", () => ({ setTextSizeAction: mocks.setTextSizeAction }));

import { AppShell } from "@/app/(app)/app/AppShell";
import { IdleGuard } from "@/app/(app)/app/IdleGuard";
import { TextSizeControl } from "@/app/(app)/app/TextSizeControl";

const ITEMS = [
  { href: "/app", label: "ภาพรวม", icon: "home" as const },
  { href: "/app/settings/users", label: "ผู้ใช้และสิทธิ์", icon: "users" as const },
  { href: "/app/account/security", label: "บัญชีของฉัน", icon: "account" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signOut.mockResolvedValue({});
  mocks.getSession.mockResolvedValue({});
  mocks.setTextSizeAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AppShell", () => {
  it("renders every nav item with a text label, marks the current page and has a labelled sign-out button", () => {
    render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    for (const item of ITEMS) {
      const link = screen.getByRole("link", { name: item.label });
      expect(link.getAttribute("href")).toBe(item.href);
      expect(nav.contains(link)).toBe(true);
    }
    expect(screen.getByRole("link", { name: "ภาพรวม" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "บัญชีของฉัน" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: "ออกจากระบบ" })).toBeTruthy();
    expect(screen.getByText("สมชาย ใจดี")).toBeTruthy();
    expect(screen.getByRole("main").textContent).toContain("เนื้อหา");
  });

  it("applies the chosen text size to the whole shell at once", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AppShell name="x" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.getAttribute("data-text-scale")).toBe("normal");
    await user.click(screen.getByRole("button", { name: "ใหญ่มาก" }));
    expect(shell.getAttribute("data-text-scale")).toBe("xlarge");
  });

  it("signs out and goes to the sign-in page", async () => {
    const user = userEvent.setup();
    render(
      <AppShell name="x" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/login"));
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });
});

describe("SignOutButton failure", () => {
  it("stays on the page and says so when the sign-out request fails", async () => {
    const user = userEvent.setup();
    mocks.signOut.mockRejectedValueOnce(new Error("offline"));
    render(
      <AppShell name="x" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ออกจากระบบไม่สำเร็จ");
    expect(mocks.push).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "ออกจากระบบ" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("TextSizeControl", () => {
  it("marks the current size with aria-pressed and calls the action with the chosen size", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<TextSizeControl size="large" onChange={onChange} />);

    expect(screen.getByRole("button", { name: "ใหญ่", pressed: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ปกติ", pressed: false })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ใหญ่มาก", pressed: false })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "ใหญ่มาก" }));
    expect(mocks.setTextSizeAction).toHaveBeenCalledWith("xlarge");
    expect(onChange).toHaveBeenCalledWith("xlarge");
  });

  it("reverts and explains when saving fails", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    mocks.setTextSizeAction.mockResolvedValueOnce({ ok: false, message: "บันทึกไม่สำเร็จ" });
    render(<TextSizeControl size="normal" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "ใหญ่" }));
    expect((await screen.findByRole("alert")).textContent).toContain("บันทึกไม่สำเร็จ");
    expect(onChange).toHaveBeenLastCalledWith("normal");
  });
});

describe("IdleGuard", () => {
  it("shows the warning with a Continue button at 13 minutes and signs out at 15", async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);

    await act(() => vi.advanceTimersByTimeAsync(12 * 60_000 + 59_000));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ใช้งานต่อ" })).toBeTruthy();
    expect(mocks.signOut).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.push).toHaveBeenCalledWith("/login");
  });

  it("Continue refreshes the session and restarts the count", async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);
    await act(() => vi.advanceTimersByTimeAsync(13 * 60_000 + 1000));

    await act(async () => {
      screen.getByRole("button", { name: "ใช้งานต่อ" }).click();
    });
    expect(mocks.getSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("activity before the warning restarts the count", async () => {
    vi.useFakeTimers();
    render(<IdleGuard />);
    await act(() => vi.advanceTimersByTimeAsync(12 * 60_000));
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    await act(() => vi.advanceTimersByTimeAsync(12 * 60_000));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
