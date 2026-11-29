// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import AboutPage from "@/app/(public)/(site)/about/page";
import BoardPage from "@/app/(public)/(site)/board/page";
import ContactPage from "@/app/(public)/(site)/contact/page";
import DonatePage from "@/app/(public)/(site)/donate/page";
import NewsPage from "@/app/(public)/(site)/news/page";
import NewsDetailPage from "@/app/(public)/(site)/news/[slug]/page";
import PrivacyPage from "@/app/(public)/(site)/privacy/page";
import ProjectsPage from "@/app/(public)/(site)/projects/page";
import ProjectPage from "@/app/(public)/(site)/projects/[slug]/page";
import SponsorsPage from "@/app/(public)/(site)/sponsors/page";
import StoriesPage from "@/app/(public)/(site)/stories/page";
import * as data from "@/app/(public)/(site)/site-data";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { NEWS, PROJECTS, page } from "../helpers/site-fixtures";

afterEach(cleanup);

describe("site pages", () => {
  it.each([
    ["about", () => AboutPage(), "เกี่ยวกับเรา"],
    ["projects", () => ProjectsPage(), "โครงการและกิจกรรม"],
    ["news", () => NewsPage(), "ข่าวสารและบทความ"],
    ["board", () => BoardPage(), "บอร์ดประกาศ"],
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

  it("the about page has the five agreed sections when the sample text is used", async () => {
    const { container } = render(await AboutPage());
    for (const id of ["history", "vision", "board", "team", "license"]) {
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it("the about page hides sections the foundation left empty", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ about: { history: "ประวัติของเรา", vision: "", mission: [], board: "", team: "", license: "" } }),
    );
    const { container } = render(await AboutPage());
    expect(container.querySelector("#history")).not.toBeNull();
    for (const id of ["vision", "board", "team", "license"]) expect(container.querySelector(`#${id}`), id).toBeNull();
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
      resolveConfig({ contact: { address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "" } }),
    );
    render(await ContactPage());
    expect(screen.getByText("โทรศัพท์")).toBeTruthy();
    expect(screen.queryByText("อีเมล")).toBeNull();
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

  it("an unknown or unpublished slug is a not-found page", async () => {
    await expect(ProjectPage({ params: Promise.resolve({ slug: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(NewsDetailPage({ params: Promise.resolve({ slug: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("list pages say so plainly when nothing is published", async () => {
    vi.mocked(data.getProjectsPage).mockResolvedValueOnce(page([]));
    render(await ProjectsPage());
    expect(screen.getByText("ยังไม่มีโครงการที่เผยแพร่ในขณะนี้")).toBeTruthy();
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
