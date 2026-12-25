// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/identity";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  contentCounts: vi.fn(),
  listSettingCards: vi.fn(),
  listItems: vi.fn(),
  publishItemAction: vi.fn(),
  archiveItemAction: vi.fn(),
  saveItemAction: vi.fn(),
  discardItemDraftAction: vi.fn(),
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
    contentCounts: mocks.contentCounts,
    listSettingCards: mocks.listSettingCards,
    listItems: mocks.listItems,
  },
}));
vi.mock("@/app/(app)/app/(guarded)/site/actions", () => ({
  publishItemAction: mocks.publishItemAction,
  archiveItemAction: mocks.archiveItemAction,
  saveItemAction: mocks.saveItemAction,
  discardItemDraftAction: mocks.discardItemDraftAction,
  saveSettingAction: vi.fn(),
  publishSettingAction: vi.fn(),
}));

import SiteHubPage from "@/app/(app)/app/(guarded)/site/page";
import ContentListPage from "@/app/(app)/app/(guarded)/site/[kind]/page";
import { FieldsForm } from "@/app/(app)/app/(guarded)/site/_components/FieldsForm";
import { ItemEditor } from "@/app/(app)/app/(guarded)/site/_components/ItemEditor";
import { ReviewPanel } from "@/app/(app)/app/(guarded)/site/_components/ReviewPanel";
import { KIND_SPECS, LINK_DESTINATIONS, SETTING_SPECS } from "@/modules/site-content";

const EDITOR: Actor = { id: "u-editor", roles: ["content_editor"] };
const PUBLISHER: Actor = { id: "u-publisher", roles: ["content_publisher"] };
const MAKER: Actor = { id: "u-maker", roles: ["maker"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.contentCounts.mockResolvedValue({
    projects: { pending: 2, published: 5 },
    news: { pending: 0, published: 3 },
    albums: { pending: 1, published: 2 },
    products: { pending: 1, published: 4 },
    testimonials: { pending: 0, published: 0 },
    sponsors: { pending: 0, published: 0 },
    books: { pending: 0, published: 0 },
  });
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
    expect(text).toContain("ตั้งค่าหน้าเว็บ");
    expect(text).toContain("ฉบับร่าง 1 การ์ด");
    expect(screen.getByRole("link", { name: /หน้าเกี่ยวกับเรา/ }).getAttribute("href")).toBe("/app/site/about");
    expect(screen.queryByRole("link", { name: /บอร์ดประกาศ/ })).toBeNull();
  });

  it("shows how many items are on the website, and groups content apart from page settings", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    render(await SiteHubPage());
    const text = document.body.textContent ?? "";
    expect(text).toContain("แสดงอยู่ 5 รายการ");
    expect(text).toContain("แสดงอยู่ 3 รายการ");
    expect(screen.getByRole("heading", { name: "เนื้อหา" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "หน้าเว็บ" })).toBeTruthy();
  });

  it("links to the live site in a new tab and to the draft preview of the home page", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    render(await SiteHubPage());
    const live = screen.getByRole("link", { name: /เปิดหน้าแรกของเว็บ/ });
    expect(live.getAttribute("href")).toBe("/");
    expect(live.getAttribute("target")).toBe("_blank");
    expect(live.getAttribute("rel")).toContain("noopener");
    expect(screen.getByRole("link", { name: /ดูตัวอย่างหน้าแรกฉบับร่าง/ }).getAttribute("href")).toBe("/app/site/preview");
  });

  it("tells a user without content roles that they have no permission", async () => {
    mocks.requireActor.mockResolvedValue(MAKER);
    render(await SiteHubPage());
    expect((screen.getByRole("alert")).textContent).toContain("คุณไม่มีสิทธิ์จัดการเนื้อหาเว็บไซต์");
    expect(mocks.contentCounts).not.toHaveBeenCalled();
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
      items: [{ id: "i1", title: "ทุนการศึกษา", status: "draft", hasDraft: false, authorId: "u-author", updatedAt: new Date("2026-11-20T03:00:00Z"), publishedAt: null, showFrom: null, showUntil: null }],
      total: 1,
      page: 1,
      pageSize: 20,
      counts: { draft: 1, published: 0, archived: 0 },
    });
    render(await ContentListPage({ params: Promise.resolve({ kind: "projects" }) }));
    expect(screen.getByRole("link", { name: /ทุนการศึกษา/ }).getAttribute("href")).toBe("/app/site/projects/i1");
    expect(screen.getByRole("link", { name: "เพิ่มโครงการ" }).getAttribute("href")).toBe("/app/site/projects/new");
    expect(document.body.textContent).toContain("แก้ไขล่าสุดโดย สมชาย");
  });

  const LIST_BASE = { total: 1, page: 1, pageSize: 20, counts: { draft: 0, published: 1, archived: 0 } };
  const ITEM = { id: "s1", title: "บริษัท ก", status: "published", hasDraft: false, authorId: "u-author", updatedAt: new Date("2026-11-20T03:00:00Z"), publishedAt: new Date("2026-11-21T03:00:00Z"), showFrom: null, showUntil: null };

  it("says a published item has an edit waiting, with words and not only colour", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    mocks.listItems.mockResolvedValue({ ...LIST_BASE, items: [{ ...ITEM, hasDraft: true }] });
    render(await ContentListPage({ params: Promise.resolve({ kind: "projects" }), searchParams: Promise.resolve({ status: "published" }) }));
    expect(document.body.textContent).toContain("แสดงอยู่ · มีฉบับแก้ไขรอเผยแพร่");
  });

  it("shows the show window of a sponsor and marks it as expired when the time has passed", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    mocks.listItems.mockResolvedValue({ ...LIST_BASE, items: [{ ...ITEM, showFrom: new Date("2020-01-01T00:00:00Z"), showUntil: new Date("2020-12-31T16:59:59.999Z") }] });
    render(await ContentListPage({ params: Promise.resolve({ kind: "sponsors" }), searchParams: Promise.resolve({ status: "published" }) }));
    const text = document.body.textContent ?? "";
    expect(text).toContain("หมดเวลาแสดง");
    expect(text).toMatch(/แสดงตั้งแต่.*ถึง/);
  });

  it("marks a published item whose start date has not come yet", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    mocks.listItems.mockResolvedValue({ ...LIST_BASE, items: [{ ...ITEM, showFrom: new Date("2999-01-01T00:00:00Z") }] });
    render(await ContentListPage({ params: Promise.resolve({ kind: "sponsors" }), searchParams: Promise.resolve({ status: "published" }) }));
    expect(document.body.textContent).toContain("รอถึงวันเริ่มแสดง");
  });

  it("does not mark an item that is inside its window, or a kind without a window", async () => {
    mocks.requireActor.mockResolvedValue(EDITOR);
    mocks.listItems.mockResolvedValue({ ...LIST_BASE, items: [{ ...ITEM, showFrom: new Date("2020-01-01T00:00:00Z"), showUntil: new Date("2999-01-01T00:00:00Z") }] });
    render(await ContentListPage({ params: Promise.resolve({ kind: "sponsors" }), searchParams: Promise.resolve({ status: "published" }) }));
    expect(document.body.textContent).not.toContain("หมดเวลาแสดง");
    cleanup();
    mocks.listItems.mockResolvedValue({ ...LIST_BASE, items: [ITEM] });
    render(await ContentListPage({ params: Promise.resolve({ kind: "projects" }), searchParams: Promise.resolve({ status: "published" }) }));
    expect(document.body.textContent).not.toContain("แสดงถึง");
  });

  it("names the draft tab and hides the add button from publishers", async () => {
    mocks.requireActor.mockResolvedValue(PUBLISHER);
    mocks.listItems.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      counts: { draft: 0, published: 0, archived: 0 },
    });
    render(await ContentListPage({ params: Promise.resolve({ kind: "projects" }) }));
    expect(screen.getByRole("link", { name: /ฉบับร่าง/ })).not.toBeNull();
    expect(screen.queryByRole("link", { name: /เพิ่มโครงการ/ })).toBeNull();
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

  it("offers the notice link as a choice of pages, defaulting to the donate page, plus an end date", async () => {
    const onSubmit = vi.fn(async () => ({ ok: true as const }));
    render(<FieldsForm idPrefix="n" fields={SETTING_SPECS.notice.fields} initial={{ enabled: "true", text: "ด่วน" }} submitLabel="บันทึกฉบับร่าง" onSubmit={onSubmit} />);
    const select = screen.getByLabelText(/ปลายทางลิงก์/) as HTMLSelectElement;
    expect(select.value).toBe("/donate");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(LINK_DESTINATIONS.map((d) => d.value));
    expect(screen.getByText(/แสดงถึงวันที่/)).toBeTruthy();
    await userEvent.selectOptions(select, "/news");
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ linkHref: "/news", text: "ด่วน" })));
  });

  it("offers only the donate button text for the hero, with no second button", () => {
    render(<FieldsForm idPrefix="h" fields={SETTING_SPECS.hero.fields} initial={{ heading: "ก", lead: "ข" }} submitLabel="บันทึกฉบับร่าง" onSubmit={vi.fn()} />);
    expect(screen.getByLabelText(/ข้อความปุ่มบริจาค/)).toBeTruthy();
    expect(screen.queryByLabelText(/ปุ่มรอง/)).toBeNull();
  });

  it("offers an image picker that explains the accepted files", () => {
    render(<FieldsForm idPrefix="p" fields={KIND_SPECS.projects.fields} initial={{}} submitLabel="บันทึกฉบับร่าง" onSubmit={vi.fn()} />);
    const picker = screen.getByLabelText("อัลบั้มภาพ");
    expect(picker.getAttribute("type")).toBe("file");
    expect(picker.getAttribute("accept")).toBe("image/jpeg,image/png,image/webp");
    expect(screen.getByText(/ไม่เกิน 5 MB/)).not.toBeNull();
  });

  it("renders decimal input mode for product price and defaults availability to in_stock", async () => {
    const onSubmit = vi.fn(async () => ({ ok: true as const }));
    render(<FieldsForm idPrefix="pr" fields={KIND_SPECS.products.fields} initial={{}} submitLabel="บันทึกฉบับร่าง" onSubmit={onSubmit} />);
    const priceInput = screen.getByLabelText(/^ราคา/);
    expect(priceInput.getAttribute("inputmode")).toBe("decimal");
    await userEvent.type(screen.getByLabelText(/^ชื่อสินค้า/), "แก้วเก็บอุณหภูมิ");
    await userEvent.type(priceInput, "350");
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับร่าง" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "แก้วเก็บอุณหภูมิ", price: "350", availability: "in_stock" })),
    );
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

  const LIVE = { kind: "testimonials", id: "x", fields: KIND_SPECS.testimonials.fields, initial: { quote: "ดี", who: "ก", consentNote: "ยินยอม" }, disabled: false } as const;

  it("tells the editor of a published item that the website keeps the old version until the edit is published", async () => {
    mocks.saveItemAction.mockResolvedValue({ ok: true, id: "x" });
    render(<ItemEditor {...LIVE} status="published" hasDraft={false} />);
    expect(screen.getByText(/เว็บยังแสดงฉบับเดิม/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "บันทึกฉบับแก้ไข" }));
    await waitFor(() => expect(mocks.saveItemAction).toHaveBeenCalled());
    const message = await screen.findByText(/บันทึกฉบับแก้ไขแล้ว/);
    expect(message.textContent).toContain("เว็บยังแสดงฉบับเดิม");
    expect(message.textContent).not.toContain("ยังไม่แสดงบนเว็บ");
  });

  it("offers to discard a pending edit after confirmation, and offers nothing when there is none", async () => {
    mocks.discardItemDraftAction.mockResolvedValue({ ok: true });
    const { rerender } = render(<ItemEditor {...LIVE} status="published" hasDraft={false} />);
    expect(screen.queryByRole("button", { name: "ทิ้งฉบับแก้ไข" })).toBeNull();
    rerender(<ItemEditor {...LIVE} status="published" hasDraft />);
    await userEvent.click(screen.getByRole("button", { name: "ทิ้งฉบับแก้ไข" }));
    await userEvent.click(await screen.findByRole("button", { name: "ยืนยันการทิ้งฉบับแก้ไข" }));
    await waitFor(() => expect(mocks.discardItemDraftAction).toHaveBeenCalledWith({ kind: "testimonials", id: "x" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("does not offer to discard when the user cannot manage content", () => {
    render(<ItemEditor {...LIVE} status="published" hasDraft disabled />);
    expect(screen.queryByRole("button", { name: "ทิ้งฉบับแก้ไข" })).toBeNull();
  });
});

describe("ReviewPanel", () => {
  it("does not let the last editor publish, and says why", () => {
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor title="ทุน" />);
    expect((screen.getByRole("button", { name: "เผยแพร่" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("status")).textContent).toContain("เผยแพร่เองไม่ได้");
  });

  it("publishes a draft for a different person", async () => {
    mocks.publishItemAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor={false} title="ทุน" />);
    await userEvent.click(screen.getByRole("button", { name: "เผยแพร่" }));
    await waitFor(() => expect(mocks.publishItemAction).toHaveBeenCalledWith({ kind: "projects", id: "i1" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows the server message when publishing is refused", async () => {
    mocks.publishItemAction.mockResolvedValue({ ok: false, message: "สถานะของรายการเปลี่ยนไปแล้ว" });
    render(<ReviewPanel kind="projects" id="i1" status="draft" isLastEditor={false} title="ทุน" />);
    await userEvent.click(screen.getByRole("button", { name: "เผยแพร่" }));
    expect((await screen.findByRole("alert")).textContent).toContain("สถานะของรายการเปลี่ยนไปแล้ว");
  });

  it("publishes a pending edit of a published item for a different person", async () => {
    mocks.publishItemAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="projects" id="i1" status="published" hasDraft isLastEditor={false} title="ทุน" />);
    expect(screen.getByText(/ยังแสดงฉบับเดิม/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "เผยแพร่ฉบับแก้ไข" }));
    await waitFor(() => expect(mocks.publishItemAction).toHaveBeenCalledWith({ kind: "projects", id: "i1" }));
  });

  it("does not let the editor of a pending edit publish it", () => {
    render(<ReviewPanel kind="projects" id="i1" status="published" hasDraft isLastEditor title="ทุน" />);
    expect((screen.getByRole("button", { name: "เผยแพร่ฉบับแก้ไข" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("เผยแพร่เองไม่ได้");
  });

  it("offers no publish button for a published item without a pending edit", () => {
    render(<ReviewPanel kind="projects" id="i1" status="published" hasDraft={false} isLastEditor={false} title="ทุน" />);
    expect(screen.queryByRole("button", { name: /เผยแพร่/ })).toBeNull();
    expect(screen.queryByText(/ยังแสดงฉบับเดิม/)).toBeNull();
  });

  it("says archiving keeps the pending edit of a published item", async () => {
    render(<ReviewPanel kind="projects" id="i1" status="published" hasDraft isLastEditor={false} title="ทุน" />);
    await userEvent.click(screen.getByRole("button", { name: "เลิกแสดง" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("ฉบับแก้ไขที่รอเผยแพร่จะถูกเก็บไว้");
  });
  it("archives a published item after confirmation", async () => {
    mocks.archiveItemAction.mockResolvedValue({ ok: true });
    render(<ReviewPanel kind="news" id="n1" status="published" isLastEditor={false} title="ข่าว" />);
    expect(screen.queryByRole("button", { name: "เผยแพร่" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "เลิกแสดง" }));
    await userEvent.click(await screen.findByRole("button", { name: "ยืนยันการเลิกแสดง" }));
    await waitFor(() => expect(mocks.archiveItemAction).toHaveBeenCalledWith({ kind: "news", id: "n1" }));
  });
});
