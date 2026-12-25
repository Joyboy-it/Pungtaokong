// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const consent = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "pungtaokong-consent" && consent.value !== undefined ? { name, value: consent.value } : undefined,
  }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/lib/db", () => ({
  withTransaction: async (fn: (tx: unknown) => unknown) => fn({}),
}));
vi.mock("@/modules/members", () => ({
  NUMBERS_PER_PAGE: 100,
  members: {
    codes: {
      publicNumbers: async () => ({ max: 0, page: 1, pages: 1, cells: [], counts: { sold: 0, locked: 0, free: 0 } }),
    },
  },
}));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());
// ตัวควบคุม motion ไม่มี DOM ของตัวเอง ใช้ตัวแทนเพื่อตรวจว่าหน้าไหนติดตั้งไว้ (พฤติกรรมจริงทดสอบใน home-test-motion.test.tsx)
vi.mock("@/app/(public)/(site)/home-test/_components/MotionController", () => ({
  MotionController: () => <div data-testid="motion-controller" />,
}));
// ตัวอ่านพลิกหน้าทดสอบแยกใน site-flipbook.test.tsx ที่นี่ตรวจเฉพาะว่าหน้าส่งข้อมูลถูกต้อง
vi.mock("@/app/(public)/(site)/_components/FlipBook", () => ({
  FlipBook: (props: { title: string; pageMediaIds: string[]; thumbMediaIds: string[]; pageWidth: number; pageHeight: number }) => (
    <div data-testid="flipbook" data-pages={props.pageMediaIds.length} data-thumbs={props.thumbMediaIds.length} data-ratio={props.pageWidth / props.pageHeight} />
  ),
}));

import { AboutView } from "@/app/(public)/(site)/about/_components/AboutView";
import AboutPage from "@/app/(public)/(site)/about/page";
import BooksPage from "@/app/(public)/(site)/books/page";
import BookDetailPage from "@/app/(public)/(site)/books/[slug]/page";
import ContactPage from "@/app/(public)/(site)/contact/page";
import DonatePage from "@/app/(public)/(site)/donate/page";
import PublicMembersPage from "@/app/(public)/(site)/members/page";
import NewsPage from "@/app/(public)/(site)/news/page";
import NewsDetailPage from "@/app/(public)/(site)/news/[slug]/page";
import PrivacyPage from "@/app/(public)/(site)/privacy/page";
import ProjectsPage from "@/app/(public)/(site)/projects/page";
import ProjectPage from "@/app/(public)/(site)/projects/[slug]/page";
import SponsorsPage from "@/app/(public)/(site)/sponsors/page";
import StoriesPage from "@/app/(public)/(site)/stories/page";
import * as data from "@/app/(public)/(site)/site-data";
import { emptyAboutSetting } from "@/modules/site-content";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { BOOKS, BOOK_CARDS, NEWS, PROJECTS, page } from "../helpers/site-fixtures";

afterEach(() => {
  consent.value = undefined;
  cleanup();
});

describe("site pages", () => {
  it.each([
    ["about", () => AboutPage(), "เกี่ยวกับเรา"],
    ["projects", () => ProjectsPage(), "โครงการและกิจกรรม"],
    ["news", () => NewsPage(), "ข่าวสารและบทความ"],
    ["books", () => BooksPage(), "วารสารและหนังสือ"],
    ["stories", () => StoriesPage(), "เสียงจากผู้รับประโยชน์และผู้บริจาค"],
    ["sponsors", () => SponsorsPage(), "ผู้สนับสนุนหลัก"],
    ["donate", () => DonatePage(), "บริจาค"],
    ["contact", () => ContactPage(), "ติดต่อเรา"],
    ["privacy", () => PrivacyPage(), "นโยบายข้อมูลส่วนบุคคล"],
  ])("%s has one main landmark and one h1", async (_name, makePage, title) => {
    render(await makePage());
    expect(screen.getAllByRole("main").length).toBe(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
  });

  it("the about page shows the sample sections and hides the license until documents are published", async () => {
    const { container } = render(await AboutPage());
    for (const id of ["history", "vision", "board", "directory"]) {
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(container.querySelector("#license")).toBeNull();
  });

  it("the about page shows documents in order and opens/closes the zoom dialog", async () => {
    const user = userEvent.setup();
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({
        about: {
          ...emptyAboutSetting(),
          history: "ประวัติของเรา",
          documents: [
            { title: "ใบอนุญาตจัดตั้ง", mediaId: "00000000-0000-4000-8000-000000000001" },
            { title: "เอกสารจดทะเบียน", mediaId: "00000000-0000-4000-8000-000000000002" },
          ],
        },
      }),
    );
    const { container } = render(await AboutPage());
    const images = container.querySelectorAll("#license img");
    expect(images[0]?.getAttribute("alt")).toBe("ใบอนุญาตจัดตั้ง");
    expect(images[0]?.getAttribute("src")).toBe("/media/00000000-0000-4000-8000-000000000001");
    expect(images[1]?.getAttribute("alt")).toBe("เอกสารจดทะเบียน");
    expect(images[1]?.getAttribute("src")).toBe("/media/00000000-0000-4000-8000-000000000002");

    await user.click(screen.getByRole("button", { name: "ขยายภาพ ใบอนุญาตจัดตั้ง" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the about page hides sections the foundation left empty", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ about: { ...emptyAboutSetting(), history: "ประวัติของเรา" } }),
    );
    const { container } = render(await AboutPage());
    expect(container.querySelector("#history")).not.toBeNull();
    for (const id of ["vision", "board", "directory", "license"]) expect(container.querySelector(`#${id}`), id).toBeNull();
  });

  it("the donate page shows channels and says online payment is not available", async () => {
    render(await DonatePage());
    expect(screen.getByRole("status").textContent).toContain("ยังไม่รับเงินออนไลน์");
    expect(screen.getByText("เลขที่บัญชี")).toBeTruthy();
    expect(screen.getByText("หมายเลขพร้อมเพย์")).toBeTruthy();
  });

  it("the donate page shows the published account details and no empty rows", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ donate: { note: "", bankName: "ธนาคารตัวอย่าง", accountName: "", accountNo: "123-4-56789-0", promptPay: "" } }),
    );
    render(await DonatePage());
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("ธนาคารตัวอย่าง")).toBeTruthy();
    expect(screen.queryByText("ชื่อบัญชี")).toBeNull();
    expect(screen.queryByText("หมายเลขพร้อมเพย์")).toBeNull();
  });

  it("the contact page lists only the filled-in contact rows", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ contact: { address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "", mapUrl: null } }),
    );
    render(await ContactPage());
    expect(screen.getByText("โทรศัพท์")).toBeTruthy();
    expect(screen.queryByText("อีเมล")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("button", { name: "แสดงแผนที่" })).toBeNull();
  });

  it("keeps the contact map unloaded until the visitor allows it", async () => {
    render(await ContactPage());
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByText("แผนที่ยังไม่โหลด")).toBeTruthy();
    expect(screen.getByRole("button", { name: "แสดงแผนที่" })).toBeTruthy();
    const link = screen.getByRole("link", { name: /เปิดใน Google Maps/ });
    expect(link.getAttribute("href")).toBe("https://www.google.com/maps/search/?api=1&query=13.6496069,100.5209709");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("shows the Google map after the visitor allows it", async () => {
    consent.value = "1.f0.m1";
    render(await ContactPage());
    const frame = screen.getByTitle("แผนที่มูลนิธิ");
    expect(frame.getAttribute("src")).toContain("https://www.google.com/maps/embed?pb=");
    expect(screen.queryByRole("button", { name: "แสดงแผนที่" })).toBeNull();
  });

  it("the privacy page names the cookies that exist and does not claim a contact form or analytics", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/ต้องให้ผู้เชี่ยวชาญด้านกฎหมายของมูลนิธิตรวจ/)).toBeTruthy();
    const page = screen.getByRole("main").textContent ?? "";
    expect(page).toContain("ไม่มีแบบฟอร์มที่เก็บข้อมูลส่วนบุคคล");
    expect(page).toContain("คุกกี้ความยินยอม (pungtaokong-consent)");
    expect(page).toContain("คุกกี้เซสชันมีเฉพาะหลังเจ้าหน้าที่เข้าสู่ระบบ");
    expect(page).toContain("คุกกี้ภาษามีเฉพาะเมื่อเปลี่ยนภาษา");
    expect(page).toContain("ไม่โหลดจนกว่าผู้เยี่ยมชมจะอนุญาต");
    expect(page).toContain("ไม่มีโฆษณา และไม่มีเครื่องมือวิเคราะห์การเข้าชม");
    expect(page).toContain("ที่อยู่ของมูลนิธิ (กรุณาแก้ไข)");
    expect(page).toContain("02-000-0000");
    expect(page).toContain("contact@example.org");
    expect(page).toContain("วิดีโอ YouTube");
    expect(page).toContain("25 ธันวาคม 2569");
    expect(screen.getByRole("link", { name: "ติดต่อเรา" }).getAttribute("href")).toBe("/contact");
  });

  it("every project and news item has a detail page with a labelled back button", async () => {
    for (const { slug } of PROJECTS) {
      render(await ProjectPage({ params: Promise.resolve({ slug }) }));
      expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/projects");
      cleanup();
    }
    for (const { slug } of NEWS) {
      render(await NewsDetailPage({ params: Promise.resolve({ slug }) }));
      expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/news");
      cleanup();
    }
  });

  it("steps through a project album and shows a single news photo without controls", async () => {
    const user = userEvent.setup();
    const first = "11111111-1111-4111-8111-111111111111";
    const second = "22222222-2222-4222-8222-222222222222";
    vi.mocked(data.getProject).mockResolvedValueOnce({ ...PROJECTS[0]!, galleryMediaIds: [first, second] });
    render(await ProjectPage({ params: Promise.resolve({ slug: "p1" }) }));
    expect(screen.getByRole("img", { name: "ภาพที่ 1" }).getAttribute("src")).toBe(`/media/${first}`);
    expect(screen.getByText("1 จาก 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ภาพ 1" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "ภาพ 2" }).getAttribute("aria-pressed")).toBe("false");
    expect((screen.getByRole("button", { name: "ก่อนหน้า" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "ภาพ 2" }));
    expect(screen.getByRole("img", { name: "ภาพที่ 2" }).getAttribute("src")).toBe(`/media/${second}`);
    expect(screen.getByRole("button", { name: "ภาพ 2" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("2 จาก 2")).toBeTruthy();
    cleanup();

    vi.mocked(data.getNews).mockResolvedValueOnce({ ...NEWS[0]!, coverMediaId: first, galleryMediaIds: [] });
    render(await NewsDetailPage({ params: Promise.resolve({ slug: "n1" }) }));
    expect(document.querySelector("img")?.getAttribute("src")).toBe(`/media/${first}`);
    expect(screen.queryByRole("button", { name: "ถัดไป" })).toBeNull();
  });

  it("advances a project album in order and loops back to the first photo", async () => {
    const first = "11111111-1111-4111-8111-111111111111";
    const second = "22222222-2222-4222-8222-222222222222";
    const original = window.matchMedia;
    const slides: Array<() => void> = [];
    window.matchMedia = vi.fn(() => ({
      matches: false,
      media: "(prefers-reduced-motion: reduce)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    const interval = vi.spyOn(window, "setInterval").mockImplementation((handler, ms) => {
      expect(ms).toBe(5000);
      slides.push(handler as () => void);
      return 1 as unknown as ReturnType<typeof setInterval>;
    });
    vi.spyOn(window, "clearInterval").mockImplementation(() => undefined);
    try {
      vi.mocked(data.getProject).mockResolvedValueOnce({ ...PROJECTS[0]!, galleryMediaIds: [first, second] });
      render(await ProjectPage({ params: Promise.resolve({ slug: "p1" }) }));
      expect(screen.getByRole("img", { name: "ภาพที่ 1" }).getAttribute("src")).toBe(`/media/${first}`);
      await act(async () => slides.at(-1)?.());
      expect(screen.getByRole("img", { name: "ภาพที่ 2" }).getAttribute("src")).toBe(`/media/${second}`);
      await act(async () => slides.at(-1)?.());
      expect(screen.getByRole("img", { name: "ภาพที่ 1" }).getAttribute("src")).toBe(`/media/${first}`);
    } finally {
      interval.mockRestore();
      vi.mocked(window.clearInterval).mockRestore();
      window.matchMedia = original;
      cleanup();
    }
  });

  it("the books list links each book card to its reader", async () => {
    render(await BooksPage());
    expect(screen.getByRole("link", { name: /วารสารมูลนิธิ ฉบับปีใหม่/ }).getAttribute("href")).toBe("/books/b1");
    expect(screen.getByText(/อ่านแบบพลิกหน้า \(4 หน้า\)/)).toBeTruthy();
  });

  it("a book page gives the reader every page and thumbnail with the page ratio, and a labelled back button", async () => {
    render(await BookDetailPage({ params: Promise.resolve({ slug: BOOKS[0]!.slug }) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(BOOKS[0]!.title);
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/books");
    const reader = screen.getByTestId("flipbook");
    expect(reader.getAttribute("data-pages")).toBe("4");
    expect(reader.getAttribute("data-thumbs")).toBe("4");
    expect(Number(reader.getAttribute("data-ratio"))).toBeCloseTo(800 / 1131);
  });

  it("an unknown or unpublished slug is a not-found page", async () => {
    await expect(BookDetailPage({ params: Promise.resolve({ slug: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ProjectPage({ params: Promise.resolve({ slug: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(NewsDetailPage({ params: Promise.resolve({ slug: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("list pages say so plainly when nothing is published", async () => {
    vi.mocked(data.getProjectsPage).mockResolvedValueOnce(page([]));
    render(await ProjectsPage());
    expect(screen.getByText("ยังไม่มีโครงการที่เผยแพร่ในขณะนี้")).toBeTruthy();
  });

  it("the news list shows each item's cover image", async () => {
    const coverMediaId = "11111111-1111-4111-8111-111111111111";
    vi.mocked(data.getNewsPage).mockResolvedValueOnce(page([{ ...NEWS[0]!, coverMediaId }]));
    const { container } = render(await NewsPage());
    expect(container.querySelector("img")?.getAttribute("src")).toBe(`/media/${coverMediaId}`);
    expect(screen.getByRole("link", { name: NEWS[0]!.title }).getAttribute("href")).toBe(`/news/${NEWS[0]!.slug}`);
  });

  it("list pages page through results with labelled links and read ?page=", async () => {
    vi.mocked(data.getNewsPage).mockResolvedValueOnce({ items: NEWS, total: 30, page: 2, pageSize: 12 });
    render(await NewsPage({ searchParams: Promise.resolve({ page: "2" }) }));
    expect(data.getNewsPage).toHaveBeenLastCalledWith(2);
    expect(screen.getByRole("link", { name: /หน้าก่อนหน้า/ }).getAttribute("href")).toBe("/news");
    expect(screen.getByRole("link", { name: /หน้าถัดไป/ }).getAttribute("href")).toBe("/news?page=3");
  });

  it("a malformed ?page= falls back to page 1", async () => {
    render(await NewsPage({ searchParams: Promise.resolve({ page: "-5abc" }) }));
    expect(data.getNewsPage).toHaveBeenLastCalledWith(1);
  });
});

describe("page motion", () => {
  it.each([
    ["about", () => AboutPage()],
    ["projects", () => ProjectsPage()],
    ["news", () => NewsPage()],
    ["books", () => BooksPage()],
    ["contact", () => ContactPage()],
  ])("%s plays the entrance effect and scroll-in effect like the homepage", async (_name, makePage) => {
    const { container } = render(await makePage());
    expect(container.querySelector('[data-motion="js"]')).not.toBeNull();
    expect(screen.getAllByTestId("motion-controller").length).toBe(1);
    expect(container.querySelector("h1")?.closest("[data-enter]")).not.toBeNull();
  });

  it.each([
    ["about", () => AboutPage()],
    ["projects", () => ProjectsPage()],
    ["news", () => NewsPage()],
    ["books", () => BooksPage()],
    ["members", () => PublicMembersPage()],
    ["contact", () => ContactPage()],
  ])("%s uses the same 1280px frame as the homepage, including the header and footer", async (_name, makePage) => {
    const { container } = render(await makePage());
    expect(container.querySelector('[data-frame="wide"]')).not.toBeNull();
    const frame = (file: string) => readFileSync(`src/app/(public)/(site)/${file}`, "utf8");
    expect(frame("site.module.css")).toMatch(/\.site:has\(\[data-page="home"\], \[data-frame="wide"\]\) \.headerInner/);
    expect(frame("sections.module.css")).toMatch(/\.innerPage\[data-frame="wide"\] \.inner \{\s*max-width: 1280px;/);
    expect(frame("about/about.module.css")).toMatch(/\.page\[data-frame="wide"\] \.inner \{\s*max-width: 1280px;/);
  });

  it("the history section animates its photo, paragraphs and timeline one by one", async () => {
    const { container } = render(await AboutPage());
    const history = container.querySelector("#history")!;
    const timelineItems = [...history.querySelectorAll("ol > li")];
    const paragraphs = [...history.querySelectorAll("p")].filter((p) => !p.closest("li"));
    expect(timelineItems.length).toBeGreaterThan(0);
    expect(paragraphs.length).toBeGreaterThan(0);
    for (const el of [...timelineItems, ...paragraphs]) expect(el.hasAttribute("data-reveal"), el.textContent ?? "").toBe(true);
    expect(history.querySelector("ol")?.closest("[data-reveal]")?.getAttribute("data-reveal")).toBe("right");
  });

  it("each list card reveals on scroll, staggered by 90ms per column position", async () => {
    const four = <T extends { slug: string }>(sample: T) => [0, 1, 2, 3].map((i) => ({ ...sample, slug: `${sample.slug}-${i}` }));
    vi.mocked(data.getProjectsPage).mockResolvedValueOnce(page(four(PROJECTS[0]!)));
    vi.mocked(data.getNewsPage).mockResolvedValueOnce(page(four(NEWS[0]!)));
    vi.mocked(data.getBooksPage).mockResolvedValueOnce(page(four(BOOK_CARDS[0]!)));
    for (const make of [() => ProjectsPage(), () => NewsPage(), () => BooksPage()]) {
      const { container, unmount } = render(await make());
      const items = [...container.querySelectorAll("li[data-reveal]")] as HTMLElement[];
      expect(items.map((li) => li.style.getPropertyValue("--reveal-delay"))).toEqual(["", "90ms", "180ms", ""]);
      unmount();
    }
  });

  it("the about and contact pages reveal their panels and sections", async () => {
    const about = render(await AboutPage());
    expect(about.container.querySelectorAll("[data-reveal]").length).toBeGreaterThan(4);
    about.unmount();
    const contact = render(await ContactPage());
    expect(contact.container.querySelector("section[data-reveal]")).not.toBeNull();
  });

  it("pages outside the requested set and the admin preview stay without motion", async () => {
    const donate = render(await DonatePage());
    expect(donate.container.querySelector("[data-motion],[data-reveal],[data-enter],[data-frame]")).toBeNull();
    expect(screen.queryByTestId("motion-controller")).toBeNull();
    donate.unmount();
    const { about } = await data.getConfig();
    const preview = render(<AboutView about={about} mediaBase="/app/site/media" />);
    expect(preview.container.querySelector("[data-motion],[data-reveal],[data-enter],[data-frame]")).toBeNull();
    expect(screen.queryByTestId("motion-controller")).toBeNull();
  });
});
