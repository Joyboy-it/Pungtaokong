// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  getDraftSettings: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/site-content", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/site-content")>()),
  siteContent: { getDraftSettings: mocks.getDraftSettings },
}));

import SitePreviewPage from "@/app/(app)/app/(guarded)/site/preview/page";

const EDITOR: Actor = { id: "u-editor", roles: ["content_editor"] };
const MAKER: Actor = { id: "u-maker", roles: ["maker"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireActor.mockResolvedValue(EDITOR);
  mocks.getDraftSettings.mockResolvedValue({
    notice: { enabled: true, text: "ข้อความร่าง", linkLabel: "ดูข่าว", linkHref: "/news", showUntil: null },
    hero: {
      heading: "หัวข้อร่าง",
      lead: "คำนำร่าง",
      imageMediaId: null,
      imageAlt: "",
      primaryLabel: "ช่วยเลย",
    },
  });
});
afterEach(cleanup);

describe("SitePreviewPage", () => {
  it("shows the draft values under a banner saying it is not live", async () => {
    render(await SitePreviewPage());
    expect(document.body.textContent).toContain("ตัวอย่างฉบับร่าง ยังไม่แสดงบนเว็บ");
    expect(screen.getByText("ข้อความร่าง")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดูข่าว" }).getAttribute("href")).toBe("/news");
    expect(screen.getByText("หัวข้อร่าง")).toBeTruthy();
    expect(screen.getByRole("link", { name: /ช่วยเลย/ }).getAttribute("href")).toBe("/donate");
    expect(screen.queryByRole("link", { name: /อ่านข่าว/ })).toBeNull();
  });

  it("does not load anything for staff without content permission", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await SitePreviewPage());
    expect(screen.getByRole("alert").textContent).toContain("คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์");
    expect(mocks.getDraftSettings).not.toHaveBeenCalled();
  });
});
