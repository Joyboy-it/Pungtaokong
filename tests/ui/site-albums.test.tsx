// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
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
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import AlbumDetailPage from "@/app/(public)/(site)/albums/[slug]/page";
import { ALBUM_GALLERY_BATCH, AlbumBentoGallery } from "@/app/(public)/(site)/albums/_components/AlbumBentoGallery";
import AlbumsPage from "@/app/(public)/(site)/albums/page";

afterEach(() => {
  consent.value = undefined;
  cleanup();
});

describe("public albums pages", () => {
  it("lists albums with Buddhist year filters, category filters, and media counts", async () => {
    render(await AlbumsPage());
    expect(screen.getByRole("heading", { name: "อัลบั้มกิจกรรม", level: 1 })).toBeTruthy();
    const filterNav = screen.getByRole("navigation", { name: "กรองอัลบั้มกิจกรรม" });
    expect(within(filterNav).getByRole("link", { name: "พ.ศ. 2569" }).getAttribute("href")).toBe("/albums?year=2026");
    expect(within(filterNav).getByRole("link", { name: "งานบุญประจำปี" }).getAttribute("href")).toBe(
      `/albums?category=${encodeURIComponent("งานบุญประจำปี")}`,
    );

    const card = screen.getByRole("link", { name: /งานบุญประจำปี 2569/ });
    expect(card.getAttribute("href")).toBe("/albums/a1");
    expect(card.textContent).toContain("2 ภาพ");
    expect(card.textContent).toContain("1 วิดีโอ");
  });

  it("renders the album Story Hero, Bento grid, media type tabs, and opens MediaLightbox", async () => {
    const user = userEvent.setup();
    render(await AlbumDetailPage({ params: Promise.resolve({ slug: "a1" }) }));

    expect(screen.getByRole("heading", { name: "งานบุญประจำปี 2569", level: 1 })).toBeTruthy();
    expect(screen.getByText("ศาลเจ้าปึงเถ่ากง")).toBeTruthy();
    expect(screen.getByText("บรรยากาศเต็มไปด้วยความศรัทธาและความร่วมแรงร่วมใจ")).toBeTruthy();

    // Videos are grouped above photos when both exist
    const videoHeading = screen.getByRole("heading", { name: "วิดีโอกิจกรรม", level: 2 });
    const photoHeading = screen.getByRole("heading", { name: "ภาพถ่ายกิจกรรม", level: 2 });
    expect(Boolean(videoHeading.compareDocumentPosition(photoHeading) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Filter to videos only
    await user.click(screen.getByRole("button", { name: "วิดีโอ (1)" }));
    expect(screen.queryByRole("button", { name: /ขยายดูภาพ/ })).toBeNull();
    const videoTile = screen.getByRole("button", { name: /เปิดดูวิดีโอ: วิดีโอสรุปบรรยากาศงานบุญ/ });
    await user.click(videoTile);

    // Lightbox opens with YouTube consent gate when cookie not set
    const dialog = screen.getByRole("dialog", { name: "งานบุญประจำปี 2569" });
    expect(within(dialog).getByRole("button", { name: "เปิดดูวิดีโอ YouTube" })).toBeTruthy();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("loads the YouTube iframe directly inside Lightbox when youtube consent was granted", async () => {
    consent.value = "2.f0.m0.y1";
    const user = userEvent.setup();
    render(await AlbumDetailPage({ params: Promise.resolve({ slug: "a1" }) }));

    await user.click(screen.getByRole("button", { name: /เปิดดูวิดีโอ: วิดีโอสรุปบรรยากาศงานบุญ/ }));
    const frame = screen.getByTitle("วิดีโอสรุปบรรยากาศงานบุญ");
    expect(frame.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
  });

  it("loads large albums progressively in batches and expands on click", async () => {
    const user = userEvent.setup();
    const manyItems = Array.from({ length: ALBUM_GALLERY_BATCH + 6 }, (_, i) => ({
      id: `item-${i + 1}`,
      kind: "image" as const,
      mediaId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      caption: "",
      alt: "",
      featured: false,
    }));

    render(<AlbumBentoGallery title="อัลบั้มใหญ่" items={manyItems} youtubeAllowed={false} />);
    expect(screen.getAllByRole("button", { name: /^ขยายดูภาพ/ }).length).toBe(ALBUM_GALLERY_BATCH);
    expect(screen.getByText(`แสดงแล้ว ${ALBUM_GALLERY_BATCH} จาก ${manyItems.length} รายการ`)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /แสดงเพิ่มอีก 6 รายการ/ }));
    expect(screen.getAllByRole("button", { name: /^ขยายดูภาพ/ }).length).toBe(manyItems.length);
  });
});
