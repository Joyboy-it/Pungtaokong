// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";
import { emptyAboutSetting } from "@/modules/site-content";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  getAboutSettingState: vi.fn(),
  saveAboutAction: vi.fn(),
  publishAboutAction: vi.fn(),
  discardAboutDraftAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity", async () => {
  const actual = await vi.importActual<typeof import("@/modules/identity")>("@/modules/identity");
  return { ...actual, displayNames: async () => new Map([["u-editor", "สมชาย"]]) };
});
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/site-content", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/site-content")>()),
  siteContent: {
    getAboutSettingState: mocks.getAboutSettingState,
  },
}));
vi.mock("@/app/(app)/app/(guarded)/site/actions", () => ({
  saveAboutAction: mocks.saveAboutAction,
  publishAboutAction: mocks.publishAboutAction,
  discardAboutDraftAction: mocks.discardAboutDraftAction,
}));

import SiteAboutAdminPage from "@/app/(app)/app/(guarded)/site/about/page";
import { AboutEditor } from "@/app/(app)/app/(guarded)/site/about/_components/AboutEditor";

const EDITOR: Actor = { id: "u-editor", roles: ["content_editor"] };
const MAKER: Actor = { id: "u-maker", roles: ["maker"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAboutSettingState.mockResolvedValue({
    values: emptyAboutSetting(),
    hasDraft: false,
    hasPublished: false,
    authorId: null,
    publishedAt: null,
    updatedAt: null,
  });
});

afterEach(cleanup);

describe("SiteAboutAdminPage", () => {
  it("blocks users without content roles", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await SiteAboutAdminPage());
    expect(screen.getByRole("alert").textContent).toContain("คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์");
    expect(mocks.getAboutSettingState).not.toHaveBeenCalled();
  });

  it("renders all 5 section headings and preview link for editors", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    render(await SiteAboutAdminPage());
    expect(screen.getByRole("heading", { name: "01 ประวัติความเป็นมา" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "02 วิสัยทัศน์และพันธกิจ" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "03 คณะกรรมการ" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "04 ทำเนียบ" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "05 ใบอนุญาตและการจดทะเบียน" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ดูตัวอย่างฉบับร่าง/ }).getAttribute("href")).toBe("/app/site/about/preview");
  });
});

describe("AboutEditor", () => {
  it("adds timeline and committee members via bulk paste and saves draft", async () => {
    const user = userEvent.setup();
    mocks.saveAboutAction.mockResolvedValue({ ok: true });
    render(
      <AboutEditor
        initial={emptyAboutSetting()}
        hasDraft={false}
        hasPublished={false}
        canManage
        canPublish={false}
        isLastEditor={false}
        lastEditorText={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "เพิ่มรายการไทม์ไลน์" }));
    await user.type(screen.getByLabelText("ปี พ.ศ. เหตุการณ์ที่ 1"), "พ.ศ. 2495");
    await user.type(screen.getByLabelText("รายละเอียดเหตุการณ์ที่ 1"), "เริ่มก่อตั้งมูลนิธิ");

    await user.click(screen.getByRole("button", { name: "เพิ่มชุดคณะกรรมการ" }));
    await user.type(screen.getByLabelText("ชื่อชุดคณะกรรมการ ชุดที่ 1"), "คณะกรรมการบริหาร");
    await user.click(screen.getByRole("button", { name: "วางรายชื่อหลายบรรทัด" }));
    await user.type(screen.getByLabelText(/วางรายชื่อหลายบรรทัดสำหรับชุดที่ 1/), "สมชาย ใจดี | รองประธาน\nสมหญิง รักดี");
    await user.click(screen.getByRole("button", { name: "เพิ่มรายชื่อทั้งหมด" }));

    await user.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    await waitFor(() => expect(mocks.saveAboutAction).toHaveBeenCalled());
    expect(mocks.saveAboutAction).toHaveBeenCalledWith(
      expect.objectContaining({
        timeline: [{ year: "พ.ศ. 2495", description: "เริ่มก่อตั้งมูลนิธิ" }],
        committees: [
          {
            title: "คณะกรรมการบริหาร",
            members: [
              { name: "สมชาย ใจดี", role: "รองประธาน" },
              { name: "สมหญิง รักดี", role: "" },
            ],
          },
        ],
      }),
    );
    expect(await screen.findByText(/บันทึกฉบับร่างแล้ว/)).toBeTruthy();
  });

  it("blocks the last editor from publishing and allows a different publisher", async () => {
    const user = userEvent.setup();
    mocks.publishAboutAction.mockResolvedValue({ ok: true });

    const { rerender } = render(
      <AboutEditor
        initial={emptyAboutSetting()}
        hasDraft
        hasPublished={false}
        canManage
        canPublish
        isLastEditor
        lastEditorText="แก้ไขล่าสุดโดย สมชาย"
      />,
    );
    expect(screen.getByText(/เผยแพร่เองไม่ได้/)).toBeTruthy();
    for (const btn of screen.getAllByRole("button", { name: "เผยแพร่ฉบับร่างนี้" })) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
    }

    rerender(
      <AboutEditor
        initial={emptyAboutSetting()}
        hasDraft
        hasPublished
        canManage
        canPublish
        isLastEditor={false}
        lastEditorText="แก้ไขล่าสุดโดย สมชาย"
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "เผยแพร่ฉบับร่างนี้" })[0]!);
    await waitFor(() => expect(mocks.publishAboutAction).toHaveBeenCalled());
  });

  it("discards a pending draft after confirmation", async () => {
    const user = userEvent.setup();
    mocks.discardAboutDraftAction.mockResolvedValue({ ok: true });
    render(
      <AboutEditor
        initial={emptyAboutSetting()}
        hasDraft
        hasPublished
        canManage
        canPublish={false}
        isLastEditor={false}
        lastEditorText={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "ทิ้งฉบับร่าง" }));
    await user.click(await screen.findByRole("button", { name: "ยืนยันการทิ้งฉบับร่าง" }));
    await waitFor(() => expect(mocks.discardAboutDraftAction).toHaveBeenCalled());
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
