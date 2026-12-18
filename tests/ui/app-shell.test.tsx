// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  revokeSessions: vi.fn(),
  getSession: vi.fn(),
  push: vi.fn(),
  setTextSizeAction: vi.fn(),
  setLanguageAction: vi.fn(),
  refresh: vi.fn(),
  pathname: vi.fn(() => "/app"),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: mocks.signOut, revokeSessions: mocks.revokeSessions, getSession: mocks.getSession },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  usePathname: () => mocks.pathname(),
}));
vi.mock("@/app/(app)/app/actions", () => ({
  setTextSizeAction: mocks.setTextSizeAction,
  setLanguageAction: mocks.setLanguageAction,
}));
vi.mock("@/i18n/actions", () => ({ setPublicLanguageAction: vi.fn(async () => ({ ok: true })) }));

import { translate } from "@/i18n";
import { AppShell } from "@/app/(app)/app/AppShell";
import shellStyles from "@/app/(app)/app/AppShell.module.css";
import { IdleGuard } from "@/app/(app)/app/IdleGuard";
import { TextSizeControl } from "@/app/(app)/app/TextSizeControl";

const ITEMS = [
  { href: "/app", labelKey: "nav.home" as const, icon: "home" as const },
  { href: "/app/settings/users", labelKey: "nav.users" as const, icon: "users" as const },
  { href: "/app/account/security", labelKey: "nav.account" as const, icon: "account" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname.mockReturnValue("/app");
  mocks.signOut.mockResolvedValue({});
  mocks.revokeSessions.mockResolvedValue({});
  mocks.getSession.mockResolvedValue({});
  mocks.setTextSizeAction.mockResolvedValue({ ok: true });
  mocks.setLanguageAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function openUserMenu(user: ReturnType<typeof userEvent.setup>) {
  const toggle = screen.getByRole("button", { name: /^เมนูผู้ใช้/ });
  await user.click(toggle);
  return toggle;
}

describe("AppShell", () => {
  it("renders every nav item with a text label and marks the current page", async () => {
    const user = userEvent.setup();
    render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    await openUserMenu(user);
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    for (const item of ITEMS) {
      const link = screen.getByRole("link", { name: translate("th", item.labelKey) });
      expect(link.getAttribute("href")).toBe(item.href);
    }
    expect(nav.contains(screen.getByRole("link", { name: "ภาพรวม" }))).toBe(true);
    expect(screen.getByRole("link", { name: "ภาพรวม" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "บัญชีของฉัน" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("main").textContent).toContain("เนื้อหา");
    expect(screen.queryByRole("link", { name: "กลับเมนู" })).toBeNull();
  });

  it("shows a LINE profile photo in the user menu and keeps the initial when there is no photo", () => {
    const picture = "https://profile.line-scdn.net/abc";
    const { rerender } = render(
      <AppShell name="สมชาย ใจดี" image={picture} items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const toggle = screen.getByRole("button", { name: "เมนูผู้ใช้ สมชาย ใจดี" });
    expect(toggle.querySelector("img")?.getAttribute("src")).toBe(picture);
    expect(toggle.textContent).toContain("สมชาย ใจดี");

    rerender(
      <AppShell name="สมชาย ใจดี" image="https://evil.example/abc" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const plain = screen.getByRole("button", { name: "เมนูผู้ใช้ สมชาย ใจดี" });
    expect(plain.querySelector("img")).toBeNull();
    expect(plain.textContent).toContain("ส");
  });

  it("shows the foundation logo beside its name, and the original mark until a logo is set", () => {
    const { rerender } = render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal" foundation={{ name: "ศาลเจ้าตัวอย่าง", logoSrc: "/media/logo" }}>
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const brand = screen.getByRole("link", { name: "ศาลเจ้าตัวอย่าง" });
    expect(brand.getAttribute("href")).toBe("/app");
    expect(brand.querySelector("img")?.getAttribute("src")).toBe("/media/logo");
    expect(brand.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(brand.querySelector("svg")).toBeNull();

    rerender(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const fallback = screen.getByRole("link", { name: "มูลนิธิ" });
    expect(fallback.querySelector("img")).toBeNull();
    expect(fallback.querySelector("svg")).toBeTruthy();
  });

  it("widens expense entry and does not render the bottom nav there", () => {
    const { container, rerender } = render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    mocks.pathname.mockReturnValue("/app/expenses/new");
    rerender(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    expect(container.firstElementChild?.className.split(" ")).toContain(shellStyles.wide);
    expect(screen.queryByRole("navigation", { name: "เมนูหลัก" })).toBeNull();

    mocks.pathname.mockReturnValue("/app/expenses/abc/edit");
    rerender(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    expect(container.firstElementChild?.className.split(" ")).toContain(shellStyles.wide);

    mocks.pathname.mockReturnValue("/app/expenses");
    rerender(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    expect(container.firstElementChild?.className.split(" ")).not.toContain(shellStyles.wide);
    expect(screen.getByRole("navigation", { name: "เมนูหลัก" })).toBeTruthy();
  });

  it("treats the auction sale counter like expense entry, but not the opening-balance form or the sale page", () => {
    const shell = () => (
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>
    );
    const { container, rerender } = render(shell());
    for (const path of ["/app/auction/sales/new", "/app/auction/sales/abc/edit"]) {
      mocks.pathname.mockReturnValue(path);
      rerender(shell());
      expect(container.firstElementChild?.className.split(" ")).toContain(shellStyles.wide);
      expect(screen.queryByRole("navigation", { name: "เมนูหลัก" })).toBeNull();
    }
    for (const path of ["/app/auction/sales/opening/new", "/app/auction/sales/abc", "/app/auction/sales"]) {
      mocks.pathname.mockReturnValue(path);
      rerender(shell());
      expect(container.firstElementChild?.className.split(" ")).not.toContain(shellStyles.wide);
      expect(screen.getByRole("navigation", { name: "เมนูหลัก" })).toBeTruthy();
    }
  });

  it("widens the member list and the number board so the tables fit", () => {
    mocks.pathname.mockReturnValue("/app/members");
    const { container, rerender } = render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    for (const path of ["/app/members", "/app/members/numbers"]) {
      mocks.pathname.mockReturnValue(path);
      rerender(
        <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
          <p>เนื้อหา</p>
        </AppShell>,
      );
      expect(container.firstElementChild?.className.split(" ")).toContain(shellStyles.wide);
    }
  });

  it("does not show a back-to-menu link on inner pages", () => {
    mocks.pathname.mockReturnValue("/app/auction/donations");
    render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    expect(screen.queryByRole("link", { name: "กลับเมนู" })).toBeNull();
  });

  it("tags every side-menu link with its icon name so each icon can have its own color", () => {
    render(
      <AppShell name="x" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    for (const link of within(nav).getAllByRole("link")) {
      expect(link.getAttribute("data-icon")).toBeTruthy();
    }
  });

  it("keeps settings, my account and sign-out in a user menu in the top bar, not in the side menu", async () => {
    const user = userEvent.setup();
    const items = [...ITEMS, { href: "/app/settings", labelKey: "nav.settings" as const, icon: "settings" as const }];
    render(
      <AppShell name="สมชาย ใจดี" items={items} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const top = screen.getByRole("banner");
    const nav = screen.getByRole("navigation", { name: "เมนูหลัก" });
    const toggle = screen.getByRole("button", { name: "เมนูผู้ใช้ สมชาย ใจดี" });
    expect(top.contains(toggle)).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "ตั้งค่า" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();

    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    for (const label of ["ตั้งค่า", "บัญชีของฉัน"]) {
      const link = screen.getByRole("link", { name: label });
      expect(top.contains(link)).toBe(true);
      expect(nav.contains(link)).toBe(false);
    }
    expect(top.contains(screen.getByRole("button", { name: "ออกจากระบบ" }))).toBe(true);
    expect(within(nav).queryByRole("button")).toBeNull();
  });

  it("closes the user menu with Escape (focus returns to the toggle), on an outside click, and after choosing a link", async () => {
    const user = userEvent.setup();
    render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    const toggle = await openUserMenu(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();
    expect(document.activeElement).toBe(toggle);

    await user.click(toggle);
    expect(screen.getByRole("button", { name: "ออกจากระบบ" })).toBeTruthy();
    await user.click(screen.getByRole("main"));
    expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();

    await user.click(toggle);
    await user.click(screen.getByRole("link", { name: "บัญชีของฉัน" }));
    expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();
  });

  it("switches the display language from the user menu and leaves the menu open", async () => {
    const user = userEvent.setup();
    render(
      <AppShell name="สมชาย ใจดี" items={ITEMS} initialTextSize="normal">
        <p>เนื้อหา</p>
      </AppShell>,
    );
    await openUserMenu(user);
    expect(screen.getByRole("button", { name: "ไทย" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(mocks.setLanguageAction).toHaveBeenCalledWith("en");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Overview" })).toBeTruthy();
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
    expect(screen.queryByRole("button", { name: "ใหญ่มาก" })).toBeNull();
    await openUserMenu(user);
    expect(screen.getByRole("banner").contains(screen.getByRole("group", { name: "ขนาดตัวอักษร" }))).toBe(true);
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
    await openUserMenu(user);
    await user.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/login"));
    expect(mocks.revokeSessions).toHaveBeenCalledTimes(1);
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
    await openUserMenu(user);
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
