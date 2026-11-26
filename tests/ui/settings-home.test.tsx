// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireActor: vi.fn() }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));

import SettingsHomePage from "@/app/(app)/app/(guarded)/settings/page";

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const hrefs = () => screen.queryAllByRole("link").map((link) => link.getAttribute("href"));

describe("settings home page", () => {
  it("shows a system_admin users, categories and approval limits but not the chart of accounts", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    render(await SettingsHomePage());
    expect(hrefs()).toEqual(["/app/settings/users", "/app/settings/categories", "/app/settings/limits"]);
  });

  it("shows a finance_admin only the chart of accounts", async () => {
    mocks.requireActor.mockResolvedValue({ id: "f", roles: ["finance_admin"] });
    render(await SettingsHomePage());
    expect(hrefs()).toEqual(["/app/settings/accounts"]);
  });

  it("shows both sets to someone holding both roles", async () => {
    mocks.requireActor.mockResolvedValue({ id: "b", roles: ["system_admin", "finance_admin"] });
    render(await SettingsHomePage());
    expect(hrefs()).toEqual([
      "/app/settings/users",
      "/app/settings/categories",
      "/app/settings/limits",
      "/app/settings/accounts",
    ]);
  });

  it("tells a user without any settings permission that there is nothing for them, with no links", async () => {
    mocks.requireActor.mockResolvedValue({ id: "m", roles: ["maker"] });
    render(await SettingsHomePage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(hrefs()).toEqual([]);
  });
});
