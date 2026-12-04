// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SponsorMarquee } from "@/app/(public)/(site)/_components/SponsorMarquee";
import type { PublicSponsor } from "@/modules/site-content";

afterEach(cleanup);

const LOGO = "55555555-5555-4555-8555-555555555555";

const sponsors = (count: number): PublicSponsor[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    name: `ผู้สนับสนุนราย ${i + 1}`,
    linkUrl: i % 2 === 0 ? `https://example.org/${i}` : null,
    logoMediaId: i % 3 === 0 ? LOGO : null,
  }));

const footer = <a href="/sponsors">ดูทั้งหมด</a>;

function renderMarquee(count: number) {
  return render(<SponsorMarquee sponsors={sponsors(count)} footer={footer} />);
}

/** การ์ดที่โปรแกรมอ่านหน้าจอเห็น (ไม่อยู่ในส่วนที่ซ่อนไว้) */
const visibleCards = (root: HTMLElement) => [...root.querySelectorAll("li")].filter((li) => !li.closest("[aria-hidden='true']"));

/** ชื่อที่อยู่ใต้ภาพ */
const captionOf = (li: Element) => li.querySelector("span:last-of-type")?.textContent?.trim();

describe("sponsor marquee", () => {
  it("has the section heading, a footer link, and each sponsor's own name under the image", () => {
    const { container } = renderMarquee(6);
    expect(screen.getByRole("heading", { name: "ผู้สนับสนุนหลัก", level: 2 }).id).toBe("sponsors");
    expect(screen.getByRole("link", { name: "ดูทั้งหมด" }).getAttribute("href")).toBe("/sponsors");
    const names = sponsors(6).map((item) => item.name);
    for (const li of container.querySelectorAll("li")) expect(names).toContain(captionOf(li));
  });

  it("shows a few sponsors as one still, centred row with nothing repeated and no pause button", () => {
    const { container } = renderMarquee(4);
    expect(container.querySelectorAll("li").length).toBe(4);
    expect(container.querySelector("ul[aria-hidden='true'], li[aria-hidden='true']")).toBeNull();
    expect(container.querySelector("[inert]")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("[data-marquee]")).toBeNull();
  });

  it("repeats the real sponsors until a set has at least 12 cards, and repeats the whole set once more for a seamless loop", () => {
    const { container } = renderMarquee(5);
    const track = container.querySelector("[data-marquee]") as HTMLElement;
    expect(track.style.getPropertyValue("--count")).toBe("15");
    expect(container.querySelectorAll("li").length).toBe(30);
    const labelOf = (li: Element) => captionOf(li);
    expect(new Set([...container.querySelectorAll("li")].map(labelOf))).toEqual(new Set(sponsors(5).map((s) => s.name)));
  });

  it("uses a single set when there are already 12 sponsors", () => {
    const { container } = renderMarquee(12);
    expect(container.querySelector("[data-marquee]")?.getAttribute("style")).toContain("--count: 12");
    expect(container.querySelectorAll("li").length).toBe(24);
  });

  it("hides every repeated card from screen readers and the keyboard, so each sponsor is read and focused once", () => {
    const { container } = renderMarquee(6);
    expect(visibleCards(container).length).toBe(6);
    const copies = [...container.querySelectorAll("ul[aria-hidden='true'], li[aria-hidden='true']")];
    expect(copies.length).toBeGreaterThan(0);
    for (const copy of copies) expect(copy.hasAttribute("inert"), copy.tagName).toBe(true);
    const visibleLinks = screen.getAllByRole("link", { name: /ผู้สนับสนุนราย/ });
    expect(visibleLinks.length).toBe(3);
  });

  it("hides the repeats inside the first set too when the sponsors are repeated to fill it", () => {
    const { container } = renderMarquee(5);
    expect(visibleCards(container).length).toBe(5);
  });

  it("names the link after the sponsor, opens it outside without the referrer, and shows the name under the image whether or not there is a logo", () => {
    const { container } = renderMarquee(6);
    const section = container as HTMLElement;
    const first = within(section).getAllByRole("link", { name: "ผู้สนับสนุนราย 1" })[0];
    expect(first.getAttribute("href")).toBe("https://example.org/0");
    expect(first.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    const logo = first.querySelector("img");
    expect(logo?.getAttribute("src")).toBe(`/media/${LOGO}`);
    // ชื่ออยู่เป็นข้อความใต้ภาพแล้ว ภาพจึงไม่ใส่ alt ซ้ำ
    expect(logo?.getAttribute("alt")).toBe("");
    expect(captionOf(first.closest("li") as Element)).toBe("ผู้สนับสนุนราย 1");
    expect(within(section).getAllByRole("link", { name: "ผู้สนับสนุนราย 3" })[0].querySelector("img")).toBeNull();
    expect(captionOf(visibleCards(container)[1])).toBe("ผู้สนับสนุนราย 2");
  });

  it("has no pause button even while moving, and puts the sponsor name after the image in every card", () => {
    const { container } = renderMarquee(6);
    expect(container.querySelector("[data-marquee]")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    for (const card of container.querySelectorAll("li > div")) {
      const caption = card.querySelector("span:last-of-type");
      expect(caption?.previousElementSibling?.className).toContain("logo");
      expect(caption?.textContent).toMatch(/^ผู้สนับสนุนราย /);
    }
  });

  it("adds no scrollable or focusable scroll area", () => {
    const { container } = renderMarquee(6);
    expect(container.querySelector("[tabindex]")).toBeNull();
  });
});
