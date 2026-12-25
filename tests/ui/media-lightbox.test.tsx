// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
const setConsent = vi.hoisted(() => vi.fn(async () => ({ ok: true as const })));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/(public)/(site)/consent-action", () => ({ setEmbedConsentAction: setConsent }));

import { MediaLightbox } from "@/app/(public)/(site)/_components/MediaLightbox";
import type { LightboxItem } from "@/app/(public)/(site)/_components/MediaLightbox";
import { PhotoAlbum } from "@/app/(public)/(site)/_components/PhotoAlbum";

afterEach(() => {
  cleanup();
  refresh.mockClear();
  setConsent.mockClear();
});

const ITEMS: LightboxItem[] = [
  {
    id: "p1",
    kind: "image",
    src: "/media/11111111-1111-4111-8111-111111111111",
    downloadHref: "/media/11111111-1111-4111-8111-111111111111?download=1",
    alt: "ภาพเปิดงาน",
    caption: "พิธีเปิดงานบุญช่วงเช้า",
  },
  {
    id: "v1",
    kind: "video",
    youtubeId: "dQw4w9WgXcQ",
    watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    posterSrc: "/media/22222222-2222-4222-8222-222222222222",
    caption: "วิดีโอสรุปบรรยากาศ",
    duration: "02:30",
  },
];

describe("MediaLightbox", () => {
  it("shows image controls (zoom, download, fullscreen, close) and supports keyboard navigation", async () => {
    const onIndexChange = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <MediaLightbox
        items={ITEMS}
        index={0}
        title="งานบุญประจำปี"
        youtubeAllowed={false}
        onIndexChange={onIndexChange}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "งานบุญประจำปี" });
    expect(within(dialog).getByText("1 จาก 2")).toBeTruthy();
    expect(within(dialog).getByText("พิธีเปิดงานบุญช่วงเช้า")).toBeTruthy();
    const dl = within(dialog).getByRole("link", { name: "ดาวน์โหลดภาพ" });
    expect(dl.getAttribute("href")).toBe("/media/11111111-1111-4111-8111-111111111111?download=1");

    const zoomBtn = within(dialog).getByRole("button", { name: "ขยายภาพ" });
    await user.click(zoomBtn);
    expect(within(dialog).getByRole("button", { name: "ย่อภาพ" })).toBeTruthy();

    // First Escape exits zoom, second Escape closes dialog
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "ขยายภาพ" })).toBeTruthy();

    await user.keyboard("{ArrowRight}");
    expect(onIndexChange).toHaveBeenCalledWith(1);

    expect((within(dialog).getByRole("button", { name: "ก่อนหน้า" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "ถัดไป" }));
    expect(onIndexChange).toHaveBeenCalledWith(1);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("gates YouTube iframe behind embed consent and unlocks it immediately on click", async () => {
    const user = userEvent.setup();
    render(
      <MediaLightbox
        items={ITEMS}
        index={1}
        title="งานบุญประจำปี"
        youtubeAllowed={false}
        onIndexChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(document.querySelector("iframe")).toBeNull();
    const ext = screen.getByRole("link", { name: /เปิดดูบน YouTube/ });
    expect(ext.getAttribute("href")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");

    await user.click(screen.getByRole("button", { name: "เปิดดูวิดีโอ YouTube" }));
    expect(setConsent).toHaveBeenCalledWith({ facebook: undefined, maps: undefined, youtube: true });
    const frame = screen.getByTitle("วิดีโอสรุปบรรยากาศ");
    expect(frame.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
  });

  it("unmounts the YouTube iframe when switching away to an image", () => {
    const { rerender } = render(
      <MediaLightbox
        items={ITEMS}
        index={1}
        title="งานบุญประจำปี"
        youtubeAllowed
        onIndexChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(document.querySelector("iframe")).toBeTruthy();

    rerender(
      <MediaLightbox
        items={ITEMS}
        index={0}
        title="งานบุญประจำปี"
        youtubeAllowed
        onIndexChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(document.querySelector("iframe")).toBeNull();
  });
});

describe("PhotoAlbum integration with MediaLightbox", () => {
  it("opens MediaLightbox from the expand button and downloads the current photo", async () => {
    const user = userEvent.setup();
    render(
      <PhotoAlbum
        title="โครงการตัวอย่าง"
        ids={["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "ขยายเต็มจอ" }));
    const dialog = screen.getByRole("dialog", { name: "โครงการตัวอย่าง" });
    expect(within(dialog).getByRole("link", { name: "ดาวน์โหลดภาพ" }).getAttribute("href")).toBe(
      "/media/11111111-1111-4111-8111-111111111111?download=1",
    );
    await user.click(within(dialog).getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
