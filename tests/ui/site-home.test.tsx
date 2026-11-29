// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import HomePage from "@/app/(public)/(site)/page";
import { resolveConfig } from "@/app/(public)/(site)/config";
import * as data from "@/app/(public)/(site)/site-data";
import { EMPTY_HOME, FULL_HOME, page } from "../helpers/site-fixtures";

afterEach(cleanup);

describe("home page", () => {
  it("has every section in the agreed order", async () => {
    render(await HomePage());
    const order = [
      { name: /ประกาศด่วน/ }, // แถบประกาศด่วน
      { name: "ร่วมกันสร้างโอกาสให้ผู้ที่ต้องการความช่วยเหลือ", level: 1 },
      { name: "โครงการเด่น", level: 2 },
      { name: "ข่าวและกิจกรรมล่าสุด", level: 2 },
      { name: "บอร์ดประกาศ", level: 2 },
      { name: "วิธีมีส่วนร่วม", level: 2 },
      { name: "เสียงจากผู้รับประโยชน์และผู้บริจาค", level: 2 },
      { name: "ผู้สนับสนุนหลัก", level: 2 },
    ];
    const nodes = order.map((o) =>
      o.level ? screen.getByRole("heading", { name: o.name, level: o.level }) : screen.getByText(o.name),
    );
    expect(screen.getByRole("region", { name: "ตัวเลขผลงาน" })).toBeTruthy();
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING, String(i)).toBeTruthy();
    }
  });

  it("has the two hero buttons: donate and see our work", async () => {
    render(await HomePage());
    expect(screen.getByRole("link", { name: "บริจาคเลย" }).getAttribute("href")).toBe("/donate");
    expect(screen.getByRole("link", { name: "ดูผลงานของเรา" }).getAttribute("href")).toBe("/projects");
  });

  it("shows the featured projects with a progress percentage in words, and a link to all of them", async () => {
    render(await HomePage());
    const rail = screen.getByRole("region", { name: "รายการโครงการเด่น" });
    expect(rail.querySelectorAll("li").length).toBe(FULL_HOME.projects.items.length + 1);
    expect(rail.textContent).toMatch(/ความคืบหน้า \d+%/);
    expect(within(rail).getByRole("link", { name: /ดูโครงการทั้งหมด/ }).getAttribute("href")).toBe("/projects");
  });

  it("labels the sponsors so they are not mistaken for donation channels", async () => {
    render(await HomePage());
    const rail = screen.getByRole("region", { name: "รายการผู้สนับสนุนหลัก" });
    const cards = rail.querySelectorAll("li");
    expect(cards.length).toBe(FULL_HOME.sponsors.items.length);
    for (const li of cards) expect(li.textContent).toContain("ผู้สนับสนุน");
    // โลโก้ที่มีลิงก์ต้องมีชื่อให้โปรแกรมอ่านหน้าจอ และลิงก์ออกนอกเว็บเปิดแบบไม่ส่งต่อข้อมูลอ้างอิง
    const link = within(rail).getByRole("link", { name: "บริษัท ก จำกัด" });
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(rail.querySelector("img")?.getAttribute("alt")).toBe("ห้างร้าน ข");
  });

  it("puts every scrolling section in a keyboard-focusable region with labelled buttons", async () => {
    render(await HomePage());
    for (const name of ["โครงการเด่น", "ข่าวและกิจกรรมล่าสุด", "เสียงจากผู้รับประโยชน์และผู้บริจาค", "ผู้สนับสนุนหลัก"]) {
      const rail = screen.getByRole("region", { name: `รายการ${name}` });
      expect(rail.getAttribute("tabindex"), name).toBe("0");
      const controls = rail.parentElement as HTMLElement;
      expect(within(controls).getByRole("button", { name: "ก่อนหน้า" })).toBeTruthy();
      expect(within(controls).getByRole("button", { name: "ถัดไป" })).toBeTruthy();
    }
    const board = screen.getByRole("region", { name: "รายการบอร์ดประกาศ" });
    const boardControls = board.parentElement as HTMLElement;
    expect(within(boardControls).getByRole("button", { name: "เลื่อนขึ้น" })).toBeTruthy();
    expect(within(boardControls).getByRole("button", { name: "เลื่อนลง" })).toBeTruthy();
  });

  it("hides the sections that have nothing published, and the whole news/board block if both are empty", async () => {
    vi.mocked(data.getHome).mockResolvedValueOnce(EMPTY_HOME);
    render(await HomePage());
    for (const name of ["โครงการเด่น", "ข่าวและกิจกรรมล่าสุด", "บอร์ดประกาศ", "เสียงจากผู้รับประโยชน์และผู้บริจาค", "ผู้สนับสนุนหลัก"]) {
      expect(screen.queryByRole("heading", { name }), name).toBeNull();
    }
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "วิธีมีส่วนร่วม" })).toBeTruthy();
  });

  it("shows a link to the full list only when there are more items than the rail holds", async () => {
    vi.mocked(data.getHome).mockResolvedValueOnce({
      ...FULL_HOME,
      sponsors: page(FULL_HOME.sponsors.items, 30),
      testimonials: page(FULL_HOME.testimonials.items),
    });
    render(await HomePage());
    expect(within(screen.getByRole("region", { name: "รายการผู้สนับสนุนหลัก" })).getByRole("link", { name: /ดูทั้งหมด/ }).getAttribute("href")).toBe("/sponsors");
    expect(within(screen.getByRole("region", { name: "รายการเสียงจากผู้รับประโยชน์และผู้บริจาค" })).queryByRole("link")).toBeNull();
  });

  it("hides the notice bar when the foundation turned it off", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: { enabled: false, text: "", linkLabel: "" } }));
    render(await HomePage());
    expect(screen.queryByText(/ประกาศด่วน/)).toBeNull();
  });

  it("uses the published hero text and an uploaded image with its description", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({
        hero: { heading: "หัวข้อของเรา", lead: "ข้อความนำของเรา", imageMediaId: "33333333-3333-4333-8333-333333333333", imageAlt: "ภาพกิจกรรม" },
      }),
    );
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("หัวข้อของเรา");
    const image = screen.getByAltText("ภาพกิจกรรม");
    expect(image.getAttribute("src")).toBe("/media/33333333-3333-4333-8333-333333333333");
  });

  it("uses no carousel, slider, or auto-advancing controls", async () => {
    const { container } = render(await HomePage());
    expect(container.querySelector("[aria-roledescription='carousel']")).toBeNull();
    expect(container.querySelector("marquee")).toBeNull();
  });
});
