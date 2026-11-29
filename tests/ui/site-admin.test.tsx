// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  pendingCounts: vi.fn(),
  listSettingCards: vi.fn(),
  listItems: vi.fn(),
  publishItemAction: vi.fn(),
  archiveItemAction: vi.fn(),
  rejectAnnouncementAction: vi.fn(),
  saveItemAction: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity", async () => {
  const actual = await vi.importActual<typeof import("@/modules/identity")>("@/modules/identity");
  return { ...actual, displayNames: async () => new Map([["u-author", "สมชาย"]]) };
});
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/site-content", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/site-content")>()),
  siteContent: {
    pendingCounts: mocks.pendingCounts,
    listSettingCards: mocks.listSettingCards,
    listItems: mocks.listItems,
  },
}));
vi.mock("@/app/(app)/app/(guarded)/site/actions", () => ({
  publishItemAction: mocks.publishItemAction,
  archiveItemAction: mocks.archiveItemAction,
  rejectAnnouncementAction: mocks.rejectAnnouncementAction,
  saveItemAction: mocks.saveItemAction,
  saveSettingAction: vi.fn(),
  publishSettingAction: vi.fn(),
}));

import SiteHubPage from "@/app/(app)/app/(guarded)/site/page";
import ContentListPage from "@/app/(app)/app/(guarded)/site/[kind]/page";
import { FieldsForm } from "@/app/(app)/app/(guarded)/site/_components/FieldsForm";
import { ItemEditor } from "@/app/(app)/app/(guarded)/site/_components/ItemEditor";
import { ReviewPanel } from "@/app/(app)/app/(guarded)/site/_components/ReviewPanel";
import { KIND_SPECS } from "@/modules/site-content";

const EDITOR: Actor = { id: "u-editor", roles: ["content_editor"] };
const PUBLISHER: Actor = { id: "u-publisher", roles: ["content_publisher"] };
const MAKER: Actor = { id: "u-maker", roles: ["maker"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pendingCounts.mockResolvedValue({ projects: 2, news: 0, testimonials: 0, sponsors: 0, announcements: 1 });
  mocks.listSettingCards.mockResolvedValue([{ key: "notice", hasDraft: true }]);
});
afterEach(cleanup);

describe("site hub", () => {
  it("shows every content area with its pending count for a content editor", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    render(await SiteHubPage());
    const text = document.body.textContent ?? "";
    expect(text).toContain("โครงการ");
    expect(text).toContain("ฉบับร่าง 2 รายการ");
    expect(text).toContain("รอตรวจ 1 รายการ");
    expect(text).toContain("ตั้งค่าหน้าเว็บ");
    expect(text).toContain("ฉบับร่าง 1 การ์ด");
    expect(screen.getByRole("link", { name: /บอร์ดประกาศ/ }).getAttribute("href")).toBe("/app/site/announcements");
  });

  it("tells a user without content roles that they have no permission", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await SiteHubPage());
    expect((screen.getByRole("alert")).textContent).toContain("คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์");
    expect(mocks.pendingCounts).not.toHaveBeenCalled();
  });
});

describe("site list", () => {
  it("returns 404 for an unknown content kind", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    await expect(ContentListPage({ params: Promise.resolve({ kind: "passwords" }) })).rejects.toThrow("NOT_FOUND");
  });

  it("lists items with status words and an add button for editors", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    mocks.listItems.mockResolvedValue({
      items: [{ id: "i1", title: "ทุนการศึกษา", status: "draft", authorId: "u-author", updatedAt: new Date("2026-11-20T03:00:00Z"), publishedAt: null }],
      total: 1,
      page: 1,
      pageSize: 20,
      counts: { draft: 1, published: 0, archived: 0, rejected: 0 },
    });
    render(await ContentListPage({ params: Promise.resolve({ kind: "projects" }) }));
    expect(screen.getByRole("link", { name: /ทุนการศึกษา/ }).getAttribute("href")).toBe("/app/site/projects/i1");
    expect(screen.getByRole("link", { name: "เพิ่มโครงการ" }).getAttribute("href")).toBe("/app/site/projects/new");
    expect(document.body.textContent).toContain("แก้ไขล่าสุดโดย สมชาย");
  });

  it("uses review wording and hides the add button from publishers", async () => {
    mocks.requireActor.mockResolvedValue(PUBLISHER);
    mocks.listItems.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      counts: { draft: 0, published: 0, archived: 0, rejected: 0 },
    });
    render(await ContentListPage({ params: Promise.resolve({ kind: "announcements" }) }));
    expect(screen.getByRole("link", { name: /รอตรวจ/ })).not.toBeNull();
    expect(screen.queryByRole("link", { name: /เพิ่มประกาศ/ })).toBeNull();
  });
});

describe("FieldsForm", () => {
  it("blocks submit and shows an error when a required field is empty", async () => {
    const onSubmit = vi.fn();
    render(<FieldsForm idPrefix="t" fields={KIND_SPECS.testimonials.fields} initial={{}} submitLabel="บันทึกฉบับร่าง" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText("กรุณากรอกข้อความ")).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^ข้อความ/)));
  });

  it("submits typed values and defaults a required select to its first option", async () => {
    const onSubmit = vi.fn(async () => ({ ok: true as const }));
    render(<FieldsForm idPrefix="p" fields={KIND_SPECS.projects.fields} initial={{}} submitLabel="บันทึกฉบับร่าง" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText(/^ชื่อโครงการ/), "ทุนการศึกษา");
    await userEvent.type(screen.getByLabelText(/^สรุปสั้น/), "สรุป");
    await userEvent.type(screen.getByLabelText(/^รายละเอียด/), "เนื้อหา");
    await userEvent.click(screen.getByRole("checkbox", { name: /โครงการเด่น/ }));
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: "ทุนการศึกษา", summary: "สรุป", body: "เนื้อหา", projectState: "ongoing", featured: "true" }),
    );
    expect(await screen.findByText(/บันทึกฉบับร่างแล้ว/)).not.toBeNull();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the server message when saving fails", async () => {
    const onSubmit = vi.fn(async () => ({ ok: false as const, message: "ความคืบหน้าต้องเป็นเลขจำนวนเต็ม" }));
    render(<FieldsForm idPrefix="p" fields={KIND_SPECS.testimonials.fields} initial={{ quote: "ดี", who: "ก", consentNote: "ยินยอม" }} submitLabel="บันทึกฉบับร่าง" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ความคืบหน้าต้องเป็นเลขจำนวนเต็ม");
  });

  it("offers an image picker that explains the accepted files", () => {
    render(<FieldsForm idPrefix="p" fields={KIND_SPECS.projects.fields} initial={{}} submitLabel="บันทึกฉบับร่าง" onSubmit={vi.fn()} />);
    const picker = screen.getByLabelText("ภาพปก");
    expect(picker.getAttribute("type")).toBe("file");
    expect(picker.getAttribute("accept")).toBe("image/jpeg,image/png,image/webp");
    expect(screen.getByText(/ไม่เกิน 5 MB/)).not.toBeNull();
  });
});

describe("ItemEditor", () => {
  it("moves to the new item page after creating it", async () => {
    mocks.saveItemAction.mockResolvedValue({ ok: true, id: "new-id" });
    render(<ItemEditor kind="testimonials" fields={KIND_SPECS.testimonials.fields} initial={{ quote: "ดี", who: "ก", consentNote: "ยินยอม" }} disabled={false} />);
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app/site/testimonials/new-id"));
  });

  it("disables saving when the user cannot manage content", () => {
    render(<ItemEditor kind="testimonials" id="x" fields={KIND_SPECS.testimonials.fields} initial={{}} disabled />);
    expect((screen.getByRole("button", { name: "บันทึกฉบับร่าง" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ReviewPanel", () => {
  it("does not let the last editor publish, and says why", () => {
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor reviewQueue={false} title="ทุน" />);
    expect((screen.getByRole("button", { name: "เผยแพร่" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("status")).textContent).toContain("เผยแพร่เองไม่ได้");
  });

  it("publishes a draft for a different person", async () => {
    mocks.publishItemAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor={false} reviewQueue={false} title="ทุน" />);
    await userEvent.click(screen.getByRole("button", { name: "เผยแพร่" }));
    await waitFor(() => expect(mocks.publishItemAction).toHaveBeenCalledWith({ kind: "projects", id: "i1" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the server message when publishing is refused", async () => {
    mocks.publishItemAction.mockResolvedValue({ ok: false, message: "สถานะของรายการเปลี่ยนไปแล้ว" });
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor={false} reviewQueue={false} title="ทุน" />);
    await userEvent.click(screen.getByRole("button", { name: "เผยแพร่" }));
    expect((await screen.findByRole("alert")).textContent).toContain("สถานะของรายการเปลี่ยนไปแล้ว");
  });

  it("asks for a reason before rejecting an announcement", async () => {
    mocks.rejectAnnouncementAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="announcements" id="a1" status="draft" isLastEditor={false} reviewQueue title="ปลูกป่า" />);
    expect((screen.getByRole("button", { name: "อนุมัติและเผยแพร่" }) as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "ไม่อนุมัติ" }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการไม่อนุมัติ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(within(dialog).getByRole("textbox"), "ข้อมูลไม่ครบ");
    await userEvent.click(confirm);
    await waitFor(() => expect(mocks.rejectAnnouncementAction).toHaveBeenCalledWith({ id: "a1", reason: "ข้อมูลไม่ครบ" }));
  });

  it("archives a published item after confirmation", async () => {
    mocks.archiveItemAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="news" id="n1" status="published" isLastEditor={false} reviewQueue={false} title="ข่าว" />);
    expect(screen.queryByRole("button", { name: "เผยแพร่" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "เลิกแสดง" }));
    await userEvent.click(await screen.findByRole("button", { name: "ยืนยันการเลิกแสดง" }));
    await waitFor(() => expect(mocks.archiveItemAction).toHaveBeenCalledWith({ kind: "news", id: "n1" }));
  });
});
