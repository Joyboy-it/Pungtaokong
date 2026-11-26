// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import HomePage from "@/app/(public)/page";
import { metadata } from "@/app/(public)/login/page";

afterEach(cleanup);

describe("public pages", () => {
  it("the home page has a sign-in link to /login and shows no currency amounts", () => {
    const { container } = render(<HomePage />);
    expect(screen.getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe("/login");
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\d+\.\d{2}/);
    expect(text).not.toContain("บาท");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("the login page is excluded from search engines", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

