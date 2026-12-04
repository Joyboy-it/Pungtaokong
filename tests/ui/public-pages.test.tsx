// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import HomePage from "@/app/(public)/(site)/page";
import { metadata } from "@/app/(public)/login/page";

afterEach(cleanup);

describe("public pages", () => {
  it("the home page has a heading and shows no currency amounts", async () => {
    const { container } = render(await HomePage());
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\d+\.\d{2}/);
    expect(text).not.toContain("บาท");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("the login page is excluded from search engines", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
